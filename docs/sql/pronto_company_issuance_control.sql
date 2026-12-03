-- 7.6: preapproval preparation and suspension only; never enables fiscal issue.
begin;
create table pronto_private.company_issuance_events(
 revision bigint generated always as identity primary key,
 business_id uuid not null references public.pronto_businesses(id) on delete restrict,
 action text not null check(action in ('prepare','review','suspend')),
 evidence_reference text not null check(length(btrim(evidence_reference)) between 5 and 500),
 version_reference text not null check(length(btrim(version_reference)) between 3 and 150),
 reason text not null check(length(btrim(reason)) between 10 and 1000),
 prior_enabled boolean not null,
 resulting_enabled boolean not null check(not resulting_enabled),
 actor_id uuid not null,
 recorded_at timestamptz not null default clock_timestamp()
);
create index company_issuance_history on pronto_private.company_issuance_events(business_id,revision desc);
alter table pronto_private.company_issuance_events enable row level security;
revoke all on pronto_private.company_issuance_events from public,anon,authenticated,service_role;
revoke all on sequence pronto_private.company_issuance_events_revision_seq from public,anon,authenticated,service_role;
create trigger company_issuance_immutable before update or delete on pronto_private.company_issuance_events for each row execute function pronto_private.guard_gl_posted();
create trigger company_issuance_no_truncate before truncate on pronto_private.company_issuance_events for each statement execute function pronto_private.guard_gl_posted();

-- Keep existing checks and serialize fiscal counter/document changes with suspension.
create or replace function pronto_private.guard_central_fiscal_series() returns trigger
language plpgsql security definer set search_path='' as $$
declare permitted boolean;
begin
 if old.status='draft' and new.status='active' and not coalesce(pronto_private.is_ubuntu_super_admin(),false) then raise exception 'fiscal_series_admin_activation_required' using errcode='42501';end if;
 if new.last_number is distinct from old.last_number then
  select enabled into permitted from pronto_private.fiscal_issue_release where business_id=old.business_id for share;
  if auth.uid() is null or not coalesce(permitted,false) then raise exception 'fiscal_series_release_required' using errcode='42501';end if;
 end if;
 return new;
end $$;
create or replace function pronto_private.guard_fiscal_document_release() returns trigger
language plpgsql security definer set search_path='' as $$
declare permitted boolean;
begin
 select enabled into permitted from pronto_private.fiscal_issue_release where business_id=new.business_id for share;
 if auth.uid() is null or not coalesce(permitted,false) then raise exception 'fiscal_document_release_required' using errcode='42501';end if;
 return new;
end $$;

create function pronto_private.admin_issuance_action(p_business uuid,p_expected bigint,p_expected_enabled boolean,p_action text,p_evidence text,p_version text,p_reason text) returns bigint
language plpgsql security definer set search_path='' as $$
declare prev pronto_private.company_issuance_events%rowtype; current_enabled boolean; rev bigint; active_scope boolean;
begin
 if auth.uid() is null or not coalesce(pronto_private.is_ubuntu_super_admin(),false) then raise exception 'admin_required' using errcode='42501';end if;
 if p_business is null or p_expected is null or p_expected<0 or p_expected_enabled is null or p_action is null or p_action not in ('prepare','review','suspend') or p_evidence is null or length(btrim(p_evidence)) not between 5 and 500 or p_version is null or length(btrim(p_version)) not between 3 and 150 or p_reason is null or length(btrim(p_reason)) not between 10 and 1000 then raise exception 'issuance_invalid';end if;
 perform pg_advisory_xact_lock(915042608);
 select (status='active' and archived_at is null and removed_at is null) into active_scope from public.pronto_businesses where id=p_business;
 if not found then raise exception 'issuance_business_missing';end if;
 select * into prev from pronto_private.company_issuance_events where business_id=p_business order by revision desc limit 1;
 select enabled into current_enabled from pronto_private.fiscal_issue_release where business_id=p_business for update;
 current_enabled:=coalesce(current_enabled,false);
 if coalesce(prev.revision,0)<>p_expected or current_enabled<>p_expected_enabled then raise exception 'issuance_conflict' using errcode='40001';end if;
 if p_action='suspend' then
  if prev.action='suspend' and not current_enabled then raise exception 'issuance_transition_invalid';end if;
  update pronto_private.fiscal_issue_release set enabled=false where business_id=p_business and enabled;
 else
  if not coalesce(active_scope,false) or current_enabled or prev.action='suspend' then raise exception 'issuance_transition_invalid';end if;
  if p_action='review' and (prev.action is null or prev.action<>'prepare') then raise exception 'issuance_transition_invalid';end if;
  if p_action='prepare' and prev.action='prepare' then raise exception 'issuance_transition_invalid';end if;
 end if;
 insert into pronto_private.company_issuance_events(business_id,action,evidence_reference,version_reference,reason,prior_enabled,resulting_enabled,actor_id)
 values(p_business,p_action,btrim(p_evidence),btrim(p_version),btrim(p_reason),current_enabled,false,auth.uid()) returning revision into rev;
 return rev;
end $$;

create function pronto_private.admin_issuance_snapshot(p_page integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare total bigint; enabled_count bigint; items jsonb; locked boolean;
begin
 if auth.uid() is null or not coalesce(pronto_private.is_ubuntu_super_admin(),false) then raise exception 'admin_required' using errcode='42501';end if;
 if p_page is null or p_page not between 0 and 100000 then raise exception 'issuance_invalid';end if;
 select count(*) into total from public.pronto_businesses;
 select count(*) into enabled_count from pronto_private.fiscal_issue_release where enabled;
 select exists(select 1 from pg_catalog.pg_trigger where tgrelid='pronto_private.fiscal_issue_release'::regclass and tgname='fiscal_preapproval_lock' and tgenabled in ('O','A')) into locked;
 select coalesce(jsonb_agg(jsonb_build_object('business_id',b.id,'name',b.name,'active_scope',b.status='active' and b.archived_at is null and b.removed_at is null,'enabled',coalesce(r.enabled,false),'authorization_reference',r.authorization_reference,'revision',coalesce(e.revision,0),'action',e.action,'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.revision desc) from (select * from pronto_private.company_issuance_events where business_id=b.id order by revision desc limit 20) h),'[]'::jsonb)) order by lower(b.name),b.id),'[]'::jsonb) into items
 from (select * from public.pronto_businesses order by lower(name),id limit 50 offset p_page::bigint*50)b
 left join pronto_private.fiscal_issue_release r on r.business_id=b.id
 left join lateral(select revision,action from pronto_private.company_issuance_events where business_id=b.id order by revision desc limit 1)e on true;
 return jsonb_build_object('page',p_page,'total',total,'enabled_count',enabled_count,'preapproval_locked',locked,'items',items);
end $$;
revoke all on function pronto_private.admin_issuance_snapshot(integer),pronto_private.admin_issuance_action(uuid,bigint,boolean,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function pronto_private.admin_issuance_snapshot(integer),pronto_private.admin_issuance_action(uuid,bigint,boolean,text,text,text,text) to authenticated;
create function public.pronto_admin_issuance_snapshot(p_page integer default 0) returns jsonb language sql stable security invoker set search_path='' as $$select pronto_private.admin_issuance_snapshot(p_page)$$;
create function public.pronto_admin_issuance_action(p_business uuid,p_expected bigint,p_expected_enabled boolean,p_action text,p_evidence text,p_version text,p_reason text) returns bigint language sql security invoker set search_path='' as $$select pronto_private.admin_issuance_action(p_business,p_expected,p_expected_enabled,p_action,p_evidence,p_version,p_reason)$$;
revoke all on function public.pronto_admin_issuance_snapshot(integer),public.pronto_admin_issuance_action(uuid,bigint,boolean,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.pronto_admin_issuance_snapshot(integer),public.pronto_admin_issuance_action(uuid,bigint,boolean,text,text,text,text) to authenticated;
commit;
