-- 7.1 Central de conformidade fiscal. No grant of fiscal issuance.
-- A documented decision is not a tax authority certificate.
lock table pronto_private.fiscal_issue_release in share row exclusive mode;
do $$begin if exists(select 1 from pronto_private.fiscal_issue_release where enabled) then raise exception 'existing_fiscal_release_requires_review';end if;end $$;
create function pronto_private.guard_fiscal_preapproval() returns trigger language plpgsql set search_path='' as $$
begin
 if new.enabled then raise exception 'fiscal_preapproval_lock' using errcode='42501';end if;
 return new;
end $$;
revoke all on function pronto_private.guard_fiscal_preapproval() from public,anon,authenticated,service_role;
create trigger fiscal_preapproval_lock before insert or update on pronto_private.fiscal_issue_release for each row execute function pronto_private.guard_fiscal_preapproval();

create table pronto_private.fiscal_compliance_events(
 revision bigint generated always as identity primary key,
 business_id uuid references public.pronto_businesses(id) on delete restrict,
 stage text not null,
 evidence_reference text not null check(length(btrim(evidence_reference)) between 3 and 300),
 version_reference text not null check(length(btrim(version_reference)) between 3 and 150),
 reason text not null check(length(btrim(reason)) between 10 and 1000),
 actor_id uuid not null,
 recorded_at timestamptz not null default clock_timestamp(),
 check((business_id is null and stage in ('preparation','submitted','under_review','response_received','corrections_required')) or (business_id is not null and stage in ('pending','reviewed','corrections_required')))
);
create index fiscal_compliance_scope_history on pronto_private.fiscal_compliance_events(business_id,revision desc);
alter table pronto_private.fiscal_compliance_events enable row level security;
revoke all on pronto_private.fiscal_compliance_events from public,anon,authenticated,service_role;
revoke all on sequence pronto_private.fiscal_compliance_events_revision_seq from public,anon,authenticated,service_role;
create trigger fiscal_compliance_immutable before update or delete on pronto_private.fiscal_compliance_events for each row execute function pronto_private.guard_gl_posted();
create trigger fiscal_compliance_no_truncate before truncate on pronto_private.fiscal_compliance_events for each statement execute function pronto_private.guard_gl_posted();

-- Keep privileged reads narrowly scoped; no customer identity, sale lines, financial amounts or credentials.
create function pronto_private.admin_fiscal_compliance_snapshot(p_page integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare platform jsonb; businesses jsonb; history jsonb; totals jsonb;
begin
 if auth.uid() is null or not pronto_private.is_ubuntu_super_admin() then raise exception 'admin_required' using errcode='42501';end if;
 if p_page is null or p_page not between 0 and 100000 then raise exception 'compliance_invalid_page';end if;
 select jsonb_build_object('revision',revision,'stage',stage,'evidence_reference',evidence_reference,'version_reference',version_reference,'reason',reason,'recorded_at',recorded_at) into platform
 from pronto_private.fiscal_compliance_events where business_id is null order by revision desc limit 1;
 platform:=coalesce(platform,jsonb_build_object('revision',0,'stage','preparation','evidence_reference',null,'version_reference',null,'reason',null,'recorded_at',null));
 select jsonb_build_object(
 'businesses', (select count(*) from public.pronto_businesses),
 'active_businesses',(select count(*) from public.pronto_businesses where status='active' and archived_at is null and removed_at is null),
 'enabled_businesses',(select count(*) from pronto_private.fiscal_issue_release where enabled),
 'configured_businesses',(select count(*) from public.pronto_fiscal_settings),
 'series',(select count(*) from public.pronto_fiscal_series),
 'active_series',(select count(*) from public.pronto_fiscal_series where status='active'),
 'accounting_plans',(select count(*) from public.pronto_accounting_plans),
 'issued_documents',(select count(*) from public.pronto_issued_fiscal_documents),
 'gl_entries',(select count(*) from public.pronto_gl_entries)
 ) into totals;
 select coalesce(jsonb_agg(jsonb_build_object('business_id',b.id,'name',b.name,'status',b.status,'archived',b.archived_at is not null or b.removed_at is not null,
 'release_enabled',coalesce(r.enabled,false),'authorization_reference',case when r.enabled then r.authorization_reference else null end,
 'fiscal_configured',exists(select 1 from public.pronto_fiscal_settings f where f.business_id=b.id),
 'accounting_plan',exists(select 1 from public.pronto_accounting_plans a where a.business_id=b.id),
 'active_series',(select count(*) from public.pronto_fiscal_series s where s.business_id=b.id and s.status='active'),
 'revision',coalesce(e.revision,0),'stage',coalesce(e.stage,'pending'),'evidence_reference',e.evidence_reference,'version_reference',e.version_reference,'reason',e.reason,'recorded_at',e.recorded_at) order by lower(b.name),b.id),'[]'::jsonb) into businesses
 from (select * from public.pronto_businesses order by lower(name),id limit 50 offset (p_page::bigint*50)) b
 left join pronto_private.fiscal_issue_release r on r.business_id=b.id
 left join lateral(select revision,stage,evidence_reference,version_reference,reason,recorded_at from pronto_private.fiscal_compliance_events where business_id=b.id order by revision desc limit 1) e on true;
 select coalesce(jsonb_agg(jsonb_build_object('revision',x.revision,'business_id',x.business_id,'business_name',b.name,'stage',x.stage,'evidence_reference',x.evidence_reference,'version_reference',x.version_reference,'reason',x.reason,'actor_id',x.actor_id,'recorded_at',x.recorded_at) order by x.revision desc),'[]'::jsonb) into history
 from(select * from pronto_private.fiscal_compliance_events order by revision desc limit 50)x left join public.pronto_businesses b on b.id=x.business_id;
 return jsonb_build_object('platform',platform,'totals',totals,'businesses',businesses,'history',history,'page',p_page,'page_size',50,'certification_verified',false,'preapproval_locked',exists(select 1 from pg_catalog.pg_trigger where tgrelid='pronto_private.fiscal_issue_release'::regclass and tgname='fiscal_preapproval_lock' and tgenabled in ('O','A')),'checked_at',statement_timestamp());
end $$;

create function pronto_private.admin_fiscal_compliance_record(p_business uuid,p_expected bigint,p_stage text,p_evidence text,p_version text,p_reason text) returns bigint
language plpgsql security definer set search_path='' as $$
declare prev bigint; next_revision bigint;
begin
 if auth.uid() is null or not pronto_private.is_ubuntu_super_admin() then raise exception 'admin_required' using errcode='42501';end if;
 if p_expected is null or p_expected<0 or p_stage is null or p_evidence is null or p_version is null or p_reason is null or length(btrim(p_evidence)) not between 3 and 300 or length(btrim(p_version)) not between 3 and 150 or length(btrim(p_reason)) not between 10 and 1000 then raise exception 'compliance_invalid';end if;
 if (p_business is null and p_stage not in ('preparation','submitted','under_review','response_received','corrections_required')) or (p_business is not null and p_stage not in ('pending','reviewed','corrections_required')) then raise exception 'compliance_invalid_stage';end if;
 if p_business is not null and not exists(select 1 from public.pronto_businesses where id=p_business and archived_at is null and removed_at is null) then raise exception 'compliance_business_unavailable';end if;
 perform pg_advisory_xact_lock(915042603);
 select coalesce(max(revision),0) into prev from pronto_private.fiscal_compliance_events where business_id is not distinct from p_business;
 if prev<>p_expected then raise exception 'compliance_revision_conflict' using errcode='40001';end if;
 insert into pronto_private.fiscal_compliance_events(business_id,stage,evidence_reference,version_reference,reason,actor_id) values(p_business,p_stage,btrim(p_evidence),btrim(p_version),btrim(p_reason),auth.uid()) returning revision into next_revision;
 return next_revision;
end $$;
revoke all on function pronto_private.admin_fiscal_compliance_snapshot(integer),pronto_private.admin_fiscal_compliance_record(uuid,bigint,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function pronto_private.admin_fiscal_compliance_snapshot(integer),pronto_private.admin_fiscal_compliance_record(uuid,bigint,text,text,text,text) to authenticated;
create function public.pronto_admin_fiscal_compliance_snapshot(p_page integer default 0) returns jsonb language sql stable security invoker set search_path='' as $$select pronto_private.admin_fiscal_compliance_snapshot(p_page)$$;
create function public.pronto_admin_fiscal_compliance_record(p_business uuid,p_expected bigint,p_stage text,p_evidence text,p_version text,p_reason text) returns bigint language sql security invoker set search_path='' as $$select pronto_private.admin_fiscal_compliance_record(p_business,p_expected,p_stage,p_evidence,p_version,p_reason)$$;
revoke all on function public.pronto_admin_fiscal_compliance_snapshot(integer),public.pronto_admin_fiscal_compliance_record(uuid,bigint,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.pronto_admin_fiscal_compliance_snapshot(integer),public.pronto_admin_fiscal_compliance_record(uuid,bigint,text,text,text,text) to authenticated;
