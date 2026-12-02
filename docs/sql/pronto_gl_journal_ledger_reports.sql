-- Phase 2.3: read-only accounting journal and general ledger.
-- Reports reflect posted entries only; no synthetic balances or legacy backfill.
create function public.pronto_gl_report(p_business uuid,p_kind text,p_from date,p_to date,p_branch uuid default null,p_account text default null) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'gl_access_denied';end if;
 if p_kind is null or p_kind not in ('journal','ledger') or p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 then raise exception 'gl_report_period_invalid';end if;
 if not exists(select 1 from public.pronto_accounting_plans where business_id=p_business) then raise exception 'gl_plan_required';end if;
 if p_branch is not null and (not exists(select 1 from public.pronto_branches where business_id=p_business and id=p_branch) or not coalesce(pronto_private.branch_allowed(p_business,p_branch),false)) then raise exception 'gl_branch_invalid';end if;
 if p_kind='ledger' and p_account is null then raise exception 'gl_account_required';end if;
 if p_account is not null and not exists(select 1 from public.pronto_gl_accounts where business_id=p_business and code=p_account) then raise exception 'gl_account_invalid';end if;
 with scope_entries as (
  select e.* from public.pronto_gl_entries e
  where e.business_id=p_business and e.entry_date<=p_to and (p_branch is null or e.branch_id=p_branch)
   and coalesce(pronto_private.branch_allowed(p_business,e.branch_id),false)
 ), opening as (
  select coalesce(sum(l.debit_cents::numeric-l.credit_cents),0) as amount
  from scope_entries e join public.pronto_gl_lines l on l.business_id=e.business_id and l.entry_id=e.id
  where p_kind='ledger' and e.entry_date<p_from and l.account_code=p_account
 ), movements as (
  select e.id as entry_id,e.entry_date,e.posted_at,e.description,e.source_kind,
   coalesce(f.document_number,e.source_record_id::text,e.source_document_id::text) as source_reference,
   coalesce(b.name,'Geral') as branch_name,l.line_no,l.account_code,a.name as account_name,l.debit_cents,l.credit_cents
  from scope_entries e join public.pronto_gl_lines l on l.business_id=e.business_id and l.entry_id=e.id
  join public.pronto_gl_accounts a on a.business_id=l.business_id and a.code=l.account_code
  left join public.pronto_issued_fiscal_documents f on f.business_id=e.business_id and f.id=e.source_document_id
  left join public.pronto_branches b on b.business_id=e.business_id and b.id=e.branch_id
  where e.entry_date>=p_from
   and (p_kind='ledger' and l.account_code=p_account or p_kind='journal' and (p_account is null or exists(select 1 from public.pronto_gl_lines x where x.business_id=e.business_id and x.entry_id=e.id and x.account_code=p_account)))
 ), totals as (
  select count(*) as row_count, count(distinct entry_id) as entry_count,coalesce(sum(debit_cents::numeric),0) as debit,coalesce(sum(credit_cents::numeric),0) as credit from movements
 ), ranked as (
  select m.*, case when p_kind='ledger' then (select amount from opening)+sum(m.debit_cents::numeric-m.credit_cents) over(order by m.entry_date,m.posted_at,m.entry_id,m.line_no rows unbounded preceding) else null end as running_balance
  from movements m
 ), limited as (
  select * from ranked order by entry_date,posted_at,entry_id,line_no limit 2000
 )
 select jsonb_build_object('business_id',p_business,'kind',p_kind,'from',p_from,'to',p_to,'branch_id',p_branch,
 'branch_name',case when p_branch is null then 'Filiais autorizadas' else (select name from public.pronto_branches where business_id=p_business and id=p_branch) end,
 'account',p_account,'account_name',(select name from public.pronto_gl_accounts where business_id=p_business and code=p_account),
 'row_count',t.row_count,'entry_count',t.entry_count,'debit_cents',t.debit::text,'credit_cents',t.credit::text,
 'opening_cents',case when p_kind='ledger' then o.amount::text else null end,
 'closing_cents',case when p_kind='ledger' then (o.amount+t.debit-t.credit)::text else null end,
 'complete',t.row_count<=2000,'preparation_only',true,
 'rows',coalesce((select jsonb_agg(jsonb_build_object('entry_id',entry_id,'date',entry_date,'branch',branch_name,'description',description,'source_kind',source_kind,'reference',source_reference,'line_no',line_no,'code',account_code,'name',account_name,'debit_cents',debit_cents::text,'credit_cents',credit_cents::text,'balance_cents',running_balance::text) order by entry_date,posted_at,entry_id,line_no) from limited),'[]'::jsonb))
 into result from totals t cross join opening o;
 return result;
end $$;
revoke all on function public.pronto_gl_report(uuid,text,date,date,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.pronto_gl_report(uuid,text,date,date,uuid,text) to authenticated;
comment on function public.pronto_gl_report(uuid,text,date,date,uuid,text) is 'Read-only journal/ledger. Journal account filter includes all counterpart lines; ledger uses exact account, opening balance from recorded prior entries only. Max 2000 rows per export; totals are complete.';
