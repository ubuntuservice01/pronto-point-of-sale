-- 8.10: extends the private 8.4 output ledger. Apply only after 8.4.
-- No exposed output/confirmation RPC, no driver, no fiscal issuance.
begin;
lock table pronto_private.fiscal_output_events in share row exclusive mode;
alter table pronto_private.fiscal_output_events drop constraint fiscal_output_events_action_check;
alter table pronto_private.fiscal_output_events add constraint fiscal_output_events_action_check
 check(action in ('original_reserved','original_confirmed','original_uncertain','original_reconciled_confirmed','original_recovery_hold','copy_reserved','copy_confirmed','copy_uncertain','copy_reconciled_confirmed','copy_recovery_hold'));
create index fiscal_output_device_history_idx on pronto_private.fiscal_output_events(business_id,device_reference,document_id,revision desc);
create or replace function pronto_private.guard_fiscal_output_transition() returns trigger language plpgsql security invoker set search_path='' as $$
declare prior text; original_device text; allowed boolean;
begin
 -- Serialize device and document operations. A device reference must be
 -- resolved from a trusted registry by the future adapter, not user input.
 perform pg_advisory_xact_lock(hashtextextended(new.business_id::text||':'||new.device_reference,0));
 perform 1 from public.pronto_issued_fiscal_documents d where d.id=new.document_id and d.business_id=new.business_id for update;
 if not found then raise exception 'fiscal_output_document_missing';end if;
 select action into prior from pronto_private.fiscal_output_events where document_id=new.document_id order by revision desc limit 1;
 select device_reference into original_device from pronto_private.fiscal_output_events where document_id=new.document_id and action='original_reserved';
 if original_device is not null and original_device is distinct from new.device_reference then raise exception 'fiscal_output_device_mismatch';end if;
 if not coalesce(((prior is null and new.action='original_reserved') or
 (prior='original_reserved' and new.action in ('original_confirmed','original_uncertain','original_recovery_hold')) or
 (prior='original_uncertain' and new.action in ('original_reconciled_confirmed','original_recovery_hold')) or
 (prior in ('original_confirmed','original_reconciled_confirmed') and new.action='copy_reserved') or
 (prior='copy_reserved' and new.action in ('copy_confirmed','copy_uncertain','copy_recovery_hold')) or
 (prior='copy_uncertain' and new.action in ('copy_reconciled_confirmed','copy_recovery_hold'))),false) then
 raise exception 'fiscal_output_transition_invalid';end if;
 if new.action in ('original_reserved','copy_reserved') then
  select enabled into allowed from pronto_private.fiscal_issue_release where business_id=new.business_id for share;
  if not coalesce(allowed,false) then raise exception 'fiscal_output_release_required' using errcode='42501';end if;
  if exists(select 1 from (
   select distinct on (document_id) document_id,action from pronto_private.fiscal_output_events
   where business_id=new.business_id and device_reference=new.device_reference and document_id<>new.document_id
   order by document_id,revision desc
  ) last_event where action in ('original_reserved','original_uncertain','original_recovery_hold','copy_reserved','copy_uncertain','copy_recovery_hold')) then
   raise exception 'fiscal_output_device_recovery_required';
  end if;
 end if;
 -- Recording a result for an existing reservation is allowed after suspension:
 -- this records history, not an authorization to issue, resend or print.
 return new;
end $$;
revoke all on function pronto_private.guard_fiscal_output_transition() from public,anon,authenticated,service_role;
create function pronto_private.audit_fiscal_output_event() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(new.business_id,new.actor_id,'fiscal.output.'||new.action,
 jsonb_build_object('document_id',new.document_id,'output_revision',new.revision,'action',new.action,'source','fiscal_output_ledger_v1'));
 return new;
end $$;
revoke all on function pronto_private.audit_fiscal_output_event() from public,anon,authenticated,service_role;
create trigger fiscal_output_event_audit after insert on pronto_private.fiscal_output_events for each row execute function pronto_private.audit_fiscal_output_event();
-- Read-only private queue for future trusted adapter; no evidence payload.
create function pronto_private.fiscal_output_recovery_queue(p_business uuid) returns table(document_id uuid,device_reference text,action text,revision bigint,recorded_at timestamptz)
language sql stable security invoker set search_path='' as $$
 select q.document_id,q.device_reference,q.action,q.revision,q.recorded_at
 from (select distinct on(e.document_id) e.document_id,e.device_reference,e.action,e.revision,e.recorded_at
 from pronto_private.fiscal_output_events e where e.business_id=p_business order by e.document_id,e.revision desc) q
 where q.action in ('original_reserved','original_uncertain','original_recovery_hold','copy_reserved','copy_uncertain','copy_recovery_hold')
 order by q.revision
$$;
revoke all on function pronto_private.fiscal_output_recovery_queue(uuid) from public,anon,authenticated,service_role;
commit;
