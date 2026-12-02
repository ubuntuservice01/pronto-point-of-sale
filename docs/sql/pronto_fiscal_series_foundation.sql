create table public.pronto_fiscal_series (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.pronto_businesses(id) on delete restrict,
 branch_id uuid,
 document_type text not null check(document_type in ('FT','FR','RC','NC','ND')),
 series_code text not null check(series_code ~ '^[A-Z0-9][A-Z0-9_-]{0,19}$'),
 fiscal_year integer not null check(fiscal_year between 2000 and 9999),
 last_number bigint not null default 0 check(last_number between 0 and 999999999999),
 status text not null default 'draft' check(status in ('draft','active','closed')),
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 closed_at timestamptz,
 unique(business_id,document_type,series_code),
 foreign key(business_id,branch_id) references public.pronto_branches(business_id,id) on delete restrict,
 check((status='closed')=(closed_at is not null))
);
alter table public.pronto_fiscal_series enable row level security;
revoke all on public.pronto_fiscal_series from public,anon,authenticated,service_role;
grant select on public.pronto_fiscal_series to authenticated;
create policy fiscal_series_read on public.pronto_fiscal_series for select to authenticated using (
 pronto_private.member_role(business_id) in ('owner','manager','finance') and pronto_private.branch_allowed(business_id,branch_id)
);
create function pronto_private.guard_fiscal_series() returns trigger language plpgsql set search_path='' as $$
begin
 if TG_OP='DELETE' then raise exception 'fiscal_series_delete_forbidden'; end if;
 if TG_OP='INSERT' then
  if new.last_number<>0 or new.status<>'draft' then raise exception 'fiscal_series_must_start_draft'; end if;
  return new;
 end if;
 if (new.id,new.business_id,new.branch_id,new.document_type,new.series_code,new.fiscal_year,new.created_by,new.created_at) is distinct from (old.id,old.business_id,old.branch_id,old.document_type,old.series_code,old.fiscal_year,old.created_by,old.created_at) then raise exception 'fiscal_series_identity_immutable'; end if;
 if old.status='closed' then raise exception 'fiscal_series_closed'; end if;
 if new.last_number<>old.last_number and (old.status<>'active' or new.status<>'active' or new.last_number<>old.last_number+1) then raise exception 'fiscal_series_invalid_increment'; end if;
 if old.status='active' and new.status='draft' then raise exception 'fiscal_series_no_reset'; end if;
 return new;
end $$;
revoke all on function pronto_private.guard_fiscal_series() from public,anon,authenticated,service_role;
create trigger guard_fiscal_series before insert or update or delete on public.pronto_fiscal_series for each row execute function pronto_private.guard_fiscal_series();
create function pronto_private.next_fiscal_number(p_business uuid,p_series uuid,p_branch uuid,p_type text) returns bigint language plpgsql security invoker set search_path='' as $$
declare n bigint;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'') not in ('owner','manager','finance','cashier') or not coalesce(pronto_private.branch_allowed(p_business,p_branch),false) then raise exception 'fiscal_series_access_denied'; end if;
 update public.pronto_fiscal_series set last_number=last_number+1
 where id=p_series and business_id=p_business and document_type=p_type and status='active' and (branch_id is null or branch_id=p_branch)
 and fiscal_year=extract(year from now() at time zone 'Africa/Maputo')::integer returning last_number into n;
 if n is null then raise exception 'fiscal_series_unavailable'; end if;
 return n;
end $$;
revoke all on function pronto_private.next_fiscal_number(uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
comment on function pronto_private.next_fiscal_number(uuid,uuid,uuid,text) is 'Internal allocator only. Must be invoked within the same transaction as immutable fiscal document insertion. Do not expose as RPC. Phase 1.1: issuance disabled.';
comment on table public.pronto_fiscal_series is 'Phase 1.1 draft fiscal series; no automatic issuance or public write grants.';
