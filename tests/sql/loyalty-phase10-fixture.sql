-- Disposable PostgreSQL 16 contract fixtures for the Fase 10 migration.
-- Never load into the actual Supabase project.
-- PostgreSQL roles are shared by all databases in the disposable CI cluster.
do $roles$
begin
 if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
 if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
 if exists(select 1 from pg_roles where rolname in ('anon','authenticated') and (rolsuper or rolbypassrls or rolcanlogin)) then
  raise exception 'unexpected privileged fixture roles';
 end if;
end $roles$;
create schema auth;
create schema extensions;
create schema pronto_private;
create extension if not exists pgcrypto with schema extensions;
create function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('pronto.test_uid',true),'')::uuid $$;
create table public.pronto_businesses(
 id uuid primary key, business_type text not null, status text not null default 'active'
);
create table public.pronto_branches(
 id uuid primary key,business_id uuid not null references public.pronto_businesses(id),
 active boolean not null default true,unique(business_id,id)
);
create table public.pronto_products(
 id uuid primary key,business_id uuid not null references public.pronto_businesses(id),
 branch_id uuid references public.pronto_branches(id),name text not null default 'Produto de teste',active boolean not null default true,
 unit text not null default 'un',allow_fractional boolean not null default false,stock numeric not null default 0,
 price_cents bigint not null default 0,revision integer not null default 0,fiscal_treatment text,fiscal_rate_bps integer,unique(business_id,id)
);
create table public.pronto_batches(id uuid primary key,business_id uuid not null,product_id uuid not null,
 lot_number text,expires_on date,qty numeric not null,unit_cost_cents bigint,received_at timestamptz not null default now());
create table public.pronto_sales(
 id uuid primary key,business_id uuid not null references public.pronto_businesses(id),
 branch_id uuid not null references public.pronto_branches(id),
 status text not null, total_cents bigint not null
);
create table public.pronto_return_headers(
 id uuid primary key,business_id uuid not null references public.pronto_businesses(id),
 sale_id uuid not null references public.pronto_sales(id), amount_cents bigint not null
);
create table public.pronto_audit_events(
 id bigserial primary key,business_id uuid not null,actor_id uuid,event text not null,payload jsonb not null
);
create table auth.users(id uuid primary key);
create table pronto_private.restaurant_tabs(
 id uuid primary key,business_id uuid not null,branch_id uuid not null,table_id uuid,
 state text not null default 'open',sale_id uuid,closed_at timestamptz,
 bill_requested_at timestamptz
);
create table pronto_private.restaurant_table_qr(
 table_id uuid primary key,business_id uuid not null,branch_id uuid not null,
 slug uuid not null,active boolean not null default true
);
create table pronto_private.restaurant_guest_sessions(
 id uuid primary key,business_id uuid not null,branch_id uuid not null,
 table_id uuid not null,tab_id uuid,qr_slug uuid not null,token_hash bytea not null,
 credential_rotated boolean not null default false,reference text not null,
 status text not null, expires_at timestamptz not null,last_decision text
);
create table pronto_private.restaurant_guest_profiles(
 session_id uuid primary key,name text not null,phone text not null
);
create function pronto_private.restaurant_role(p_business uuid,p_branch uuid) returns text
 language sql stable as $$ select case when auth.uid() is not null
  and exists(select 1 from public.pronto_branches f
   where f.business_id=p_business and f.id=p_branch)
  then coalesce(current_setting('pronto.test_role',true),'owner') else null end $$;
create function pronto_private.restaurant_premium_state(p_business uuid,p_branch uuid) returns text
 language sql stable as $$ select case when exists(select 1 from public.pronto_branches
  where business_id=p_business and id=p_branch and active)
  then 'active' else 'inactive' end $$;
create function pronto_private.restaurant_guest_require_post() returns void
 language plpgsql as $$
begin if coalesce(current_setting('request.method',true),'POST') <> 'POST' then
  raise exception 'restaurant_post_required' using errcode='22023'; end if; end $$;
-- The test PG environment does not grant public direct table access.
grant usage on schema public to anon,authenticated;
grant usage on schema extensions to anon,authenticated;
insert into auth.users(id) values('11111111-1111-4111-8111-111111111111');
insert into public.pronto_businesses(id,business_type)
values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','restaurant'),
      ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','restaurant');
insert into public.pronto_branches(id,business_id)
values('aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
      ('bbbbbbbb-bbbb-4bbb-8bbb-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
insert into public.pronto_products(id,business_id,branch_id)
values('aaaaaaaa-aaaa-4aaa-8aaa-cccccccccccc','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb');
select set_config('pronto.test_uid','11111111-1111-4111-8111-111111111111',false);
select set_config('pronto.test_role','owner',false);
