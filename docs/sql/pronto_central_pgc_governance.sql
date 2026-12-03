-- 7.3: central PGC governance. Preserve the existing catalogue and every tenant account.
lock table public.pronto_pgc_templates,public.pronto_accounting_plans,public.pronto_gl_accounts in share row exclusive mode;
do $$begin
 if (select count(*) from public.pronto_pgc_templates where template_version='MZ-PE-2009-base-v1')<>437 or
 (select count(*) from public.pronto_pgc_templates where template_version='MZ-PE-2009-base-v1' and source_kind='official')<>433 or
 exists(select 1 from public.pronto_accounting_plans) or exists(select 1 from public.pronto_gl_accounts) then
 raise exception 'pgc_baseline_requires_review';end if;
end $$;

-- Freeze all existing rows and prevent additions to the published version.
-- A future catalogue requires a deliberately reviewed deployment migration.
create function pronto_private.guard_pgc_catalog_frozen() returns trigger
language plpgsql set search_path='' as $$
begin raise exception 'pgc_catalog_frozen' using errcode='42501';end $$;
revoke all on function pronto_private.guard_pgc_catalog_frozen() from public,anon,authenticated,service_role;
create trigger pgc_catalog_frozen_row before insert or update or delete on public.pronto_pgc_templates for each row execute function pronto_private.guard_pgc_catalog_frozen();
create trigger pgc_catalog_frozen_truncate before truncate on public.pronto_pgc_templates for each statement execute function pronto_private.guard_pgc_catalog_frozen();
create trigger pgc_plan_immutable before update or delete on public.pronto_accounting_plans for each row execute function pronto_private.guard_gl_posted();
create trigger pgc_plan_no_truncate before truncate on public.pronto_accounting_plans for each statement execute function pronto_private.guard_gl_posted();

create function pronto_private.assert_pgc_account_shape(p_version text,p_code text,p_name text,p_official boolean,p_postable boolean,p_active boolean) returns void
language plpgsql stable security definer set search_path='' as $$
declare t public.pronto_pgc_templates%rowtype; parent text;
begin
 if p_version is null or p_code is null or p_name is null or length(btrim(p_name)) not between 2 and 250 or p_official is null or p_postable is null or p_active is null then raise exception 'pgc_account_shape_invalid' using errcode='22023';end if;
 select * into t from public.pronto_pgc_templates where template_version=p_version and code=p_code;
 if found then
  if p_name is distinct from t.name or p_official is distinct from (t.source_kind='official') or p_postable is distinct from t.postable or not p_active then raise exception 'pgc_official_account_mismatch' using errcode='22023';end if;
  return;
 end if;
 -- Only the established company subaccount namespace is permitted outside the catalogue.
 if p_official or not p_postable or p_code !~ '^[1-8]([.][0-9]{1,5}){1,5}[.]9[0-9]{4}$' or right(p_code,5)='90000' then raise exception 'pgc_custom_account_invalid' using errcode='22023';end if;
 parent:=regexp_replace(p_code,'[.][^.]+$','');
 if not exists(select 1 from public.pronto_pgc_templates where template_version=p_version and code=parent and source_kind='official') then raise exception 'pgc_custom_parent_invalid' using errcode='22023';end if;
end $$;
revoke all on function pronto_private.assert_pgc_account_shape(text,text,text,boolean,boolean,boolean) from public,anon,authenticated,service_role;
create function pronto_private.guard_pgc_account_catalog() returns trigger
language plpgsql security definer set search_path='' as $$
declare v text;
begin
 select template_version into v from public.pronto_accounting_plans where business_id=new.business_id;
 perform pronto_private.assert_pgc_account_shape(v,new.code,new.name,new.official,new.postable,new.active);
 return new;
end $$;
revoke all on function pronto_private.guard_pgc_account_catalog() from public,anon,authenticated,service_role;
create trigger pgc_account_catalog_guard before insert or update on public.pronto_gl_accounts for each row execute function pronto_private.guard_pgc_account_catalog();

-- Immutable review log, not a mechanism for changing statutory accounts.
create table pronto_private.pgc_catalog_review_events(
 revision bigint generated always as identity primary key,
 template_version text not null check(template_version='MZ-PE-2009-base-v1'),
 stage text not null check(stage in ('review_requested','technical_review_recorded','corrections_required')),
 legal_reference text not null check(length(btrim(legal_reference)) between 3 and 500),
 proposed_version text not null check(length(btrim(proposed_version)) between 3 and 150),
 reason text not null check(length(btrim(reason)) between 10 and 2000),
 actor_id uuid not null,
 recorded_at timestamptz not null default clock_timestamp()
);
alter table pronto_private.pgc_catalog_review_events enable row level security;
revoke all on pronto_private.pgc_catalog_review_events from public,anon,authenticated,service_role;
revoke all on sequence pronto_private.pgc_catalog_review_events_revision_seq from public,anon,authenticated,service_role;
create trigger pgc_review_immutable before update or delete on pronto_private.pgc_catalog_review_events for each row execute function pronto_private.guard_gl_posted();
create trigger pgc_review_no_truncate before truncate on pronto_private.pgc_catalog_review_events for each statement execute function pronto_private.guard_gl_posted();

create function pronto_private.admin_pgc_catalog_snapshot() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare accounts jsonb; history jsonb; rev bigint; counts jsonb;
begin
 if auth.uid() is null or not pronto_private.is_ubuntu_super_admin() then raise exception 'admin_required' using errcode='42501';end if;
 select jsonb_agg(jsonb_build_object('code',code,'name',name,'parent_code',parent_code,'postable',postable,'source_kind',source_kind) order by code) into accounts from public.pronto_pgc_templates where template_version='MZ-PE-2009-base-v1';
 select coalesce(max(revision),0) into rev from pronto_private.pgc_catalog_review_events;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.revision desc),'[]'::jsonb) into history from (select revision,stage,legal_reference,proposed_version,reason,actor_id,recorded_at from pronto_private.pgc_catalog_review_events order by revision desc limit 100)x;
 select jsonb_build_object('total',count(*),'official',count(*) filter(where source_kind='official'),'technical',count(*) filter(where source_kind='technical'),'postable',count(*) filter(where postable),'plans',(select count(*) from public.pronto_accounting_plans where template_version='MZ-PE-2009-base-v1'),'custom_accounts',(select count(*) from public.pronto_gl_accounts a join public.pronto_accounting_plans p on p.business_id=a.business_id where not exists(select 1 from public.pronto_pgc_templates t where t.template_version=p.template_version and t.code=a.code))) into counts from public.pronto_pgc_templates where template_version='MZ-PE-2009-base-v1';
 return jsonb_build_object('template_version','MZ-PE-2009-base-v1','regime','PGC-PE','legal_reference','Decreto n.º 70/2009, de 22 de Dezembro — catálogo de referência','accounts',accounts,'counts',counts,'sha256',encode(sha256(convert_to(accounts::text,'UTF8')),'hex'),'revision',rev,'history',history,'frozen',((select count(*) from pg_trigger where tgrelid='public.pronto_pgc_templates'::regclass and tgname in ('pgc_catalog_frozen_row','pgc_catalog_frozen_truncate') and tgenabled in ('O','A'))=2),'checked_at',statement_timestamp());
end $$;
create function pronto_private.admin_pgc_catalog_review(p_expected bigint,p_stage text,p_legal text,p_version text,p_reason text) returns bigint
language plpgsql security definer set search_path='' as $$
declare prev bigint; next_revision bigint;
begin
 if auth.uid() is null or not pronto_private.is_ubuntu_super_admin() then raise exception 'admin_required' using errcode='42501';end if;
 if p_expected is null or p_expected<0 or p_stage is null or p_stage not in ('review_requested','technical_review_recorded','corrections_required') or p_legal is null or length(btrim(p_legal)) not between 3 and 500 or p_version is null or length(btrim(p_version)) not between 3 and 150 or p_reason is null or length(btrim(p_reason)) not between 10 and 2000 then raise exception 'pgc_review_invalid';end if;
 perform pg_advisory_xact_lock(915042605);
 select coalesce(max(revision),0) into prev from pronto_private.pgc_catalog_review_events;
 if prev<>p_expected then raise exception 'pgc_review_revision_conflict' using errcode='40001';end if;
 insert into pronto_private.pgc_catalog_review_events(template_version,stage,legal_reference,proposed_version,reason,actor_id) values('MZ-PE-2009-base-v1',p_stage,btrim(p_legal),btrim(p_version),btrim(p_reason),auth.uid()) returning revision into next_revision;
 return next_revision;
end $$;
revoke all on function pronto_private.admin_pgc_catalog_snapshot(),pronto_private.admin_pgc_catalog_review(bigint,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function pronto_private.admin_pgc_catalog_snapshot(),pronto_private.admin_pgc_catalog_review(bigint,text,text,text,text) to authenticated;
create function public.pronto_admin_pgc_catalog_snapshot() returns jsonb language sql stable security invoker set search_path='' as $$select pronto_private.admin_pgc_catalog_snapshot()$$;
create function public.pronto_admin_pgc_catalog_review(p_expected bigint,p_stage text,p_legal text,p_version text,p_reason text) returns bigint language sql security invoker set search_path='' as $$select pronto_private.admin_pgc_catalog_review(p_expected,p_stage,p_legal,p_version,p_reason)$$;
revoke all on function public.pronto_admin_pgc_catalog_snapshot(),public.pronto_admin_pgc_catalog_review(bigint,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.pronto_admin_pgc_catalog_snapshot(),public.pronto_admin_pgc_catalog_review(bigint,text,text,text,text) to authenticated;
