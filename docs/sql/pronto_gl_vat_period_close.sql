-- Internal accounting close, not submission. Supported path: reconciled domestic VAT,
-- sequential months, prior excess carried only with documented timely filing.
create table public.pronto_gl_vat_periods(
 id uuid primary key default gen_random_uuid(), business_id uuid not null references public.pronto_accounting_plans(business_id) on delete restrict,
 month date not null check(month=pg_catalog.date_trunc('month',month::timestamp)::date),
 snapshot jsonb not null, prior_credit_cents bigint not null check(prior_credit_cents>=0),
 payable_cents bigint not null check(payable_cents>=0), credit_cents bigint not null check(credit_cents>=0),
 prior_filing_reference text, closing_entry_id uuid not null, closed_by uuid not null references auth.users(id),closed_at timestamptz not null default now(),
 unique(business_id,month), unique(business_id,closing_entry_id),
 foreign key(business_id,closing_entry_id) references public.pronto_gl_entries(business_id,id) on delete restrict,
 check(payable_cents=0 or credit_cents=0),check(prior_credit_cents=0 or length(btrim(coalesce(prior_filing_reference,'')))>=5)
);
alter table public.pronto_gl_vat_periods enable row level security;
revoke all on public.pronto_gl_vat_periods from public,anon,authenticated,service_role;
grant select on public.pronto_gl_vat_periods to authenticated;
create policy vat_period_owner_read on public.pronto_gl_vat_periods for select to authenticated using(pronto_private.member_role(business_id)='owner');
create trigger vat_period_immutable before update or delete on public.pronto_gl_vat_periods for each row execute function pronto_private.guard_gl_posted();
create trigger vat_period_no_truncate before truncate on public.pronto_gl_vat_periods for each statement execute function pronto_private.guard_gl_posted();
alter table public.pronto_gl_entries drop constraint pronto_gl_entries_source_kind_check;
alter table public.pronto_gl_entries add constraint pronto_gl_entries_source_kind_check check(source_kind in ('fiscal','purchase','purchase_payment','expense','expense_reversal','inventory_cost','customer_refund','vat_close'));
create function pronto_private.vat_period_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare d date;
begin
 d:=case when tg_table_name='pronto_gl_entries' then (to_jsonb(new)->>'entry_date')::date else (to_jsonb(new)->>'document_date')::date end;
 perform pg_advisory_xact_lock(hashtextextended('vat-close:'||new.business_id::text,0));
 if exists(select 1 from public.pronto_gl_vat_periods v where v.business_id=new.business_id and v.month>=date_trunc('month',d::timestamp)::date) then raise exception 'vat_period_closed';end if;
 return new;
end $$;
revoke all on function pronto_private.vat_period_guard() from public,anon,authenticated,service_role;
create trigger vat_period_guard_fiscal before insert on public.pronto_issued_fiscal_documents for each row execute function pronto_private.vat_period_guard();
create trigger vat_period_guard_gl before insert on public.pronto_gl_entries for each row execute function pronto_private.vat_period_guard();

-- Pure settlement journal calculation: clear current VAT accounts into assessment,
-- consume prior recoverable amount, then transfer net to payable or recoverable.
create function pronto_private.vat_close_lines(p_accounts jsonb,p_prior bigint) returns jsonb language sql immutable security invoker set search_path='' as $$
 with source as(select x.code,x.net from jsonb_to_recordset(p_accounts) x(code text,net numeric) where x.net<>0),
 moves as(
 select code,-net signed from source
 union all select '4.4.3.5',sum(net) from source having coalesce(sum(net),0)<>0
 union all select '4.4.3.8',-p_prior::numeric where p_prior>0
 union all select '4.4.3.5',p_prior::numeric where p_prior>0
 ), n as(select coalesce(sum(net),0)+p_prior balance from source),
 all_moves as(select * from moves union all select '4.4.3.5',-balance from n where balance<>0 union all select case when balance>0 then '4.4.3.8' else '4.4.3.7' end,balance from n where balance<>0),
 grouped as(select code,sum(signed) net from all_moves group by code having sum(signed)<>0)
 select coalesce(jsonb_agg(jsonb_build_object('code',code,'debit',greatest(net,0)::bigint,'credit',greatest(-net,0)::bigint) order by code),'[]'::jsonb) from grouped
$$;
revoke all on function pronto_private.vat_close_lines(jsonb,bigint) from public,anon,authenticated,service_role;
grant execute on function pronto_private.vat_close_lines(jsonb,bigint) to authenticated;

create function pronto_private.close_vat_period(p_business uuid,p_month date,p_prior_filing text,p_confirm boolean) returns uuid language plpgsql security definer set search_path='' as $$
declare r jsonb; prev public.pronto_gl_vat_periods%rowtype; existing uuid; period_id uuid:=gen_random_uuid(); entry_id uuid; prior bigint:=0; last_day date; lines jsonb; amounts jsonb; total bigint; net bigint; num int;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'gl_access_denied';end if;
 if p_confirm is distinct from true or p_month is null or p_month<>date_trunc('month',p_month::timestamp)::date or p_month>=date_trunc('month',now() at time zone 'Africa/Maputo')::date then raise exception 'vat_close_confirm_completed_month';end if;
 perform pg_advisory_xact_lock(hashtextextended('vat-close:'||p_business::text,0));
 select id into existing from public.pronto_gl_vat_periods where business_id=p_business and month=p_month;
 if found then return existing;end if;
 if not exists(select 1 from pronto_private.fiscal_issue_release where business_id=p_business and enabled) then raise exception 'gl_release_not_authorized';end if;
 select * into prev from public.pronto_gl_vat_periods where business_id=p_business order by month desc limit 1;
 if found then
  if p_month<>(prev.month+interval '1 month')::date then raise exception 'vat_close_month_sequence';end if;
  prior:=prev.credit_cents;
  if prior>0 and (p_prior_filing is null or length(btrim(p_prior_filing))<5 or length(p_prior_filing)>500) then raise exception 'vat_prior_timely_filing_reference_required';end if;
 else
  if exists(select 1 from public.pronto_gl_entries where business_id=p_business and entry_date<p_month) or exists(select 1 from public.pronto_issued_fiscal_documents where business_id=p_business and document_date<p_month) then raise exception 'vat_close_start_at_first_recorded_month';end if;
 end if;
 r:=public.pronto_gl_vat_assessment(p_business,p_month);
 if not coalesce((r->>'posting_enabled')::boolean,false) or not coalesce((r->>'ledger_reconciled')::boolean,false) or (r->>'unposted_fiscal_count')::bigint<>0 or (r->>'unposted_input_count')::bigint<>0 or (r->>'unissued_sale_count')::bigint<>0 or (r->>'duplicate_supplier_reference_groups')::bigint<>0 then raise exception 'vat_close_reconciliation_pending';end if;
 last_day:=(r->>'to')::date;
 select coalesce(jsonb_agg(jsonb_build_object('code',account_code,'net',n)),'[]'::jsonb) into amounts from (select l.account_code,sum(l.debit_cents::numeric-l.credit_cents) n from public.pronto_gl_entries e join public.pronto_gl_lines l on l.business_id=e.business_id and l.entry_id=e.id where e.business_id=p_business and e.entry_date between p_month and last_day and l.account_code in ('4.4.3.3.1','4.4.3.2.1','4.4.3.2.2','4.4.3.2.3') group by l.account_code) a;
 if coalesce((select sum((x->>'net')::numeric) from jsonb_array_elements(amounts) x),0)<>-(r->>'period_net')::numeric then raise exception 'vat_close_account_mismatch';end if;
 -- Reject unsupported VAT accounts and external/manual adjustments rather than invent postings.
 if exists(select 1 from public.pronto_gl_entries e join public.pronto_gl_lines l on l.business_id=e.business_id and l.entry_id=e.id where e.business_id=p_business and e.entry_date between p_month and last_day and l.account_code like '4.4.3.%' and l.account_code not in ('4.4.3.3.1','4.4.3.2.1','4.4.3.2.2','4.4.3.2.3')) then raise exception 'vat_close_unsupported_adjustments';end if;
 net:=(r->>'period_net')::bigint-prior;
 lines:=pronto_private.vat_close_lines(amounts,prior);
 if exists(select 1 from jsonb_array_elements(lines) x where not exists(select 1 from public.pronto_gl_accounts a where a.business_id=p_business and a.code=x->>'code' and a.postable and a.active)) then raise exception 'vat_close_accounts_required';end if;
 select coalesce(sum((x->>'debit')::bigint),0),count(*) into total,num from jsonb_array_elements(lines) x;
 insert into public.pronto_gl_entries(business_id,branch_id,source_kind,source_record_id,entry_date,description,debit_cents,credit_cents,line_count,posted_by,source_evidence) values(p_business,null,'vat_close',period_id,last_day,'Apuramento IVA '||to_char(p_month,'YYYY-MM'),total,total,num,auth.uid(),jsonb_build_object('month',p_month,'prior_credit',prior,'prior_filing_reference',p_prior_filing)) returning id into entry_id;
 insert into public.pronto_gl_lines(business_id,entry_id,line_no,account_code,line_role,debit_cents,credit_cents)
 select p_business,entry_id,i::int,x->>'code','vat',(x->>'debit')::bigint,(x->>'credit')::bigint from jsonb_array_elements(lines) with ordinality as a(x,i);
 insert into public.pronto_gl_vat_periods(id,business_id,month,snapshot,prior_credit_cents,payable_cents,credit_cents,prior_filing_reference,closing_entry_id,closed_by) values(period_id,p_business,p_month,r,prior,greatest(net,0),greatest(-net,0),case when prior>0 then btrim(p_prior_filing) else null end,entry_id,auth.uid());
 return period_id;
end $$;
revoke all on function pronto_private.close_vat_period(uuid,date,text,boolean) from public,anon,authenticated,service_role;
grant execute on function pronto_private.close_vat_period(uuid,date,text,boolean) to authenticated;
create function public.pronto_gl_vat_close(p_business uuid,p_month date,p_prior_filing text,p_confirm boolean) returns uuid language sql security invoker set search_path='' as $$select pronto_private.close_vat_period(p_business,p_month,p_prior_filing,p_confirm)$$;
revoke all on function public.pronto_gl_vat_close(uuid,date,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.pronto_gl_vat_close(uuid,date,text,boolean) to authenticated;
comment on table public.pronto_gl_vat_periods is 'Immutable internal period close. No declaration submission or official credit entitlement. Prior filing must be documented and timely; refund claims/external adjustments require separate workflow.';
