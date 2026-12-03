-- 8.4: private state contract for a future trusted fiscal-device adapter.
-- Intentionally NO exposed RPC, no grant to API roles and no physical print.
begin;
create table pronto_private.fiscal_output_events(
 revision bigint generated always as identity primary key,
 business_id uuid not null,
 document_id uuid not null,
 action text not null check(action in ('original_reserved','original_confirmed','copy_reserved','copy_confirmed','original_uncertain','copy_uncertain')),
 device_reference text not null check(length(btrim(device_reference)) between 3 and 150),
 evidence_reference text not null check(length(btrim(evidence_reference)) between 5 and 500),
 actor_id uuid not null,
 recorded_at timestamptz not null default clock_timestamp(),
 foreign key(business_id,document_id) references public.pronto_issued_fiscal_documents(business_id,id) on delete restrict,
 unique(document_id,action)
);
alter table pronto_private.fiscal_output_events enable row level security;
revoke all on pronto_private.fiscal_output_events from public,anon,authenticated,service_role;
revoke all on sequence pronto_private.fiscal_output_events_revision_seq from public,anon,authenticated,service_role;
create trigger fiscal_output_immutable before update or delete on pronto_private.fiscal_output_events for each row execute function pronto_private.guard_gl_posted();
create trigger fiscal_output_no_truncate before truncate on pronto_private.fiscal_output_events for each statement execute function pronto_private.guard_gl_posted();
create function pronto_private.guard_fiscal_output_transition() returns trigger language plpgsql security invoker set search_path='' as $$
declare prior text; original_device text; allowed boolean;
begin
 -- Serialize all events for the same document, including initial reservation.
 perform 1 from public.pronto_issued_fiscal_documents d where d.id=new.document_id and d.business_id=new.business_id for update;
 if not found then raise exception 'fiscal_output_document_missing';end if;
 -- The record is not a legal authorization and cannot bypass preapproval.
 select enabled into allowed from pronto_private.fiscal_issue_release where business_id=new.business_id for share;
 if not coalesce(allowed,false) then raise exception 'fiscal_output_release_required' using errcode='42501';end if;
 select action into prior from pronto_private.fiscal_output_events where document_id=new.document_id order by revision desc limit 1;
 if not coalesce(((prior is null and new.action='original_reserved') or
 (prior='original_reserved' and new.action in ('original_confirmed','original_uncertain')) or
 (prior='original_confirmed' and new.action='copy_reserved') or
 (prior='copy_reserved' and new.action in ('copy_confirmed','copy_uncertain'))),false) then
 raise exception 'fiscal_output_transition_invalid';end if;
 select device_reference into original_device from pronto_private.fiscal_output_events where document_id=new.document_id and action='original_reserved';
 if original_device is not null and original_device is distinct from new.device_reference then raise exception 'fiscal_output_device_mismatch';end if;
 return new;
end $$;
revoke all on function pronto_private.guard_fiscal_output_transition() from public,anon,authenticated,service_role;
create trigger fiscal_output_transition before insert on pronto_private.fiscal_output_events for each row execute function pronto_private.guard_fiscal_output_transition();
commit;
