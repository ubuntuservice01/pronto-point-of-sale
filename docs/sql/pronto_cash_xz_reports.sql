-- 8.2 - preparatory operational X/Z per cash session; no fiscal issuance or counters.
begin;
create table pronto_private.cash_z_archive(
 session_id uuid primary key references public.pronto_cash_sessions(id) on delete restrict,
 business_id uuid not null references public.pronto_businesses(id) on delete restrict,
 branch_id uuid not null references public.pronto_branches(id) on delete restrict,
 captured_at timestamptz not null default clock_timestamp(),
 report jsonb not null check(jsonb_typeof(report)='object')
);
alter table pronto_private.cash_z_archive enable row level security;
revoke all on pronto_private.cash_z_archive from public,anon,authenticated,service_role;
create trigger cash_z_immutable before update or delete on pronto_private.cash_z_archive for each row execute function pronto_private.guard_gl_posted();
create trigger cash_z_no_truncate before truncate on pronto_private.cash_z_archive for each statement execute function pronto_private.guard_gl_posted();

-- Shared source for live X and frozen Z. Cash movements already include cash refunds;
-- return totals are separate context, never deducted a second time from expected cash.
create function pronto_private.cash_xz_collect(s public.pronto_cash_sessions,p_kind text) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare cash jsonb; sales jsonb; returns_data jsonb; expected bigint; actual_expected bigint;
begin
 cash:=pronto_private.cash_totals(s.business_id,s.id);
 actual_expected:=(cash->>'expected_cash_cents')::bigint;
 expected:=case when p_kind='Z' then coalesce(s.expected_at_close_cents,s.emergency_expected_cash_cents) else actual_expected end;
 select jsonb_build_object('count',count(*),'gross_cents',coalesce(sum(a.total_cents),0),'discount_cents',coalesce(sum(a.discount_cents),0),
 'net_cents',case when count(*) filter(where a.net_subtotal_cents is null or a.vat_amount_cents is null or a.net_subtotal_cents+a.vat_amount_cents<>a.total_cents)=0 then coalesce(sum(a.net_subtotal_cents),0) end,
 'vat_cents',case when count(*) filter(where a.net_subtotal_cents is null or a.vat_amount_cents is null or a.net_subtotal_cents+a.vat_amount_cents<>a.total_cents)=0 then coalesce(sum(a.vat_amount_cents),0) end,
 'other_status_count',count(*) filter(where a.status is distinct from 'completed')) into sales
 from public.pronto_sales a where a.business_id=s.business_id and a.branch_id=s.branch_id and a.session_id=s.id;
 select jsonb_build_object('count',count(*),'gross_cents',coalesce(sum(r.amount_cents),0),
 'net_cents',case when count(*) filter(where r.net_amount_cents is null or r.vat_amount_cents is null or r.net_amount_cents+r.vat_amount_cents<>r.amount_cents)=0 then coalesce(sum(r.net_amount_cents),0) end,
 'vat_cents',case when count(*) filter(where r.net_amount_cents is null or r.vat_amount_cents is null or r.net_amount_cents+r.vat_amount_cents<>r.amount_cents)=0 then coalesce(sum(r.vat_amount_cents),0) end)
 into returns_data from public.pronto_return_headers r where r.business_id=s.business_id and r.branch_id=s.branch_id and r.session_id=s.id;
 return jsonb_build_object('available',true,'kind',p_kind,'official_fiscal',false,'session_id',s.id,'business_id',s.business_id,'branch_id',s.branch_id,
 'terminal',s.device_id,'operator_id',s.operator_id,'opened_at',s.opened_at,'closed_at',case when p_kind='Z' then s.closed_at else null end,
 'close_type',case when p_kind='Z' then coalesce(s.close_type,case when s.emergency_closed_by is not null then 'exceptional_counted' end) else null end,
 'closed_by',case when p_kind='Z' then coalesce(s.closed_by,s.emergency_closed_by) else null end,
 'generated_at',statement_timestamp(),'sales',sales,'returns',returns_data,'cash',cash,'expected_cents',expected,
 'counted_cents',case when p_kind='Z' then s.counted_cash_cents else null end,
 'difference_cents',case when p_kind='Z' and s.counted_cash_cents is not null and expected is not null then s.counted_cash_cents-expected else null end,
 'reconciled',expected is not null and expected=actual_expected,
 'coverage','session_only');
end $$;
revoke all on function pronto_private.cash_xz_collect(public.pronto_cash_sessions,text) from public,anon,authenticated,service_role;

-- Capture at the existing close; never generate a Z for old sessions.
create function pronto_private.capture_cash_z() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.status is distinct from 'closed' and new.status='closed' then
  insert into pronto_private.cash_z_archive(session_id,business_id,branch_id,report)
   values(new.id,new.business_id,new.branch_id,pronto_private.cash_xz_collect(new,'Z'));
 end if;
 return new;
end $$;
revoke all on function pronto_private.capture_cash_z() from public,anon,authenticated,service_role;
create trigger cash_z_capture after update of status on public.pronto_cash_sessions for each row
 when (old.status is distinct from 'closed' and new.status='closed') execute function pronto_private.capture_cash_z();

create function pronto_private.cash_xz(p_business uuid,p_branch uuid,p_session uuid,p_kind text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare s public.pronto_cash_sessions%rowtype; saved jsonb;
begin
 -- Owner-only for first phase: never reveal blind-close totals to cashiers.
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'cash_xz_owner_required' using errcode='42501';end if;
 if p_business is null or p_branch is null or p_session is null or p_kind is null or p_kind not in ('X','Z') then raise exception 'cash_xz_invalid';end if;
 select * into s from public.pronto_cash_sessions where id=p_session and business_id=p_business and branch_id=p_branch;
 if not found then raise exception 'cash_xz_session_unavailable' using errcode='42501';end if;
 if p_kind='X' then
  if s.status is distinct from 'open' then raise exception 'cash_xz_not_open';end if;
  return pronto_private.cash_xz_collect(s,'X');
 end if;
 if s.status is distinct from 'closed' then raise exception 'cash_xz_not_closed';end if;
 select report into saved from pronto_private.cash_z_archive where session_id=p_session and business_id=p_business and branch_id=p_branch;
 return coalesce(saved,jsonb_build_object('available',false,'kind','Z','official_fiscal',false,'session_id',p_session,'business_id',p_business,'branch_id',p_branch));
end $$;
revoke all on function pronto_private.cash_xz(uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function pronto_private.cash_xz(uuid,uuid,uuid,text) to authenticated;
create function public.pronto_cash_xz(p_business uuid,p_branch uuid,p_session uuid,p_kind text) returns jsonb language sql stable security invoker set search_path='' as $$select pronto_private.cash_xz(p_business,p_branch,p_session,p_kind)$$;
revoke all on function public.pronto_cash_xz(uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.pronto_cash_xz(uuid,uuid,uuid,text) to authenticated;
commit;
