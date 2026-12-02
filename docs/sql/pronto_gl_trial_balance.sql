-- Phase 2.4: trial balance over posted journal entries only.
-- Shared pure calculation, tested independently without touching live records.
create function pronto_private.gl_trial_compute(p_accounts jsonb,p_include_zero boolean) returns jsonb
language sql immutable security invoker set search_path='' as $$
 with amounts as (
  select a.code,a.name,a.opening_debit,a.opening_credit,a.period_debit,a.period_credit
  from jsonb_to_recordset(p_accounts) as a(code text,name text,opening_debit numeric,opening_credit numeric,period_debit numeric,period_credit numeric)
 ), balances as (
  select code,name,greatest(opening_debit-opening_credit,0) as opening_d,greatest(opening_credit-opening_debit,0) as opening_c,
   period_debit as movement_d,period_credit as movement_c,
   opening_debit+period_debit as accumulated_d,opening_credit+period_credit as accumulated_c,
   greatest(opening_debit-opening_credit+period_debit-period_credit,0) as closing_d,
   greatest(opening_credit-opening_debit+period_credit-period_debit,0) as closing_c
  from amounts
 ), visible as (
  select * from balances where p_include_zero or opening_d<>0 or opening_c<>0 or movement_d<>0 or movement_c<>0 or accumulated_d<>0 or accumulated_c<>0
 ), totals as (
  select coalesce(sum(opening_d),0) od,coalesce(sum(opening_c),0) oc,
   coalesce(sum(movement_d),0) md,coalesce(sum(movement_c),0) mc,
   coalesce(sum(accumulated_d),0) ad,coalesce(sum(accumulated_c),0) ac,
   coalesce(sum(closing_d),0) cd,coalesce(sum(closing_c),0) cc from balances
 )
 select jsonb_build_object('row_count',(select count(*) from visible),
  'balanced',od=oc and md=mc and ad=ac and cd=cc,
  'totals',jsonb_build_object('opening_debit',od::text,'opening_credit',oc::text,'period_debit',md::text,'period_credit',mc::text,'accumulated_debit',ad::text,'accumulated_credit',ac::text,'closing_debit',cd::text,'closing_credit',cc::text),
  'rows',coalesce((select jsonb_agg(jsonb_build_object('code',code,'name',name,'opening_debit',opening_d::text,'opening_credit',opening_c::text,'period_debit',movement_d::text,'period_credit',movement_c::text,'accumulated_debit',accumulated_d::text,'accumulated_credit',accumulated_c::text,'closing_debit',closing_d::text,'closing_credit',closing_c::text) order by string_to_array(code,'.')::int[]) from visible),'[]'::jsonb)) from totals
$$;
revoke all on function pronto_private.gl_trial_compute(jsonb,boolean) from public,anon,authenticated,service_role;
grant execute on function pronto_private.gl_trial_compute(jsonb,boolean) to authenticated;
create function public.pronto_gl_trial_balance(p_business uuid,p_from date,p_to date,p_branch uuid default null,p_include_zero boolean default false) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare plan public.pronto_accounting_plans%rowtype; amounts jsonb; result jsonb; branch_name text; entries bigint; active_config boolean;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'gl_access_denied';end if;
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or p_include_zero is null then raise exception 'gl_report_period_invalid';end if;
 select * into plan from public.pronto_accounting_plans where business_id=p_business;
 if not found then raise exception 'gl_plan_required';end if;
 if p_branch is not null then
  select name into branch_name from public.pronto_branches where business_id=p_business and id=p_branch;
  if not found or not coalesce(pronto_private.branch_allowed(p_business,p_branch),false) then raise exception 'gl_branch_invalid';end if;
 else branch_name:='Todas as filiais autorizadas';end if;
 with movements as (
  select l.account_code,
   coalesce(sum(l.debit_cents::numeric) filter(where e.entry_date<p_from),0) od,
   coalesce(sum(l.credit_cents::numeric) filter(where e.entry_date<p_from),0) oc,
   coalesce(sum(l.debit_cents::numeric) filter(where e.entry_date>=p_from),0) md,
   coalesce(sum(l.credit_cents::numeric) filter(where e.entry_date>=p_from),0) mc
  from public.pronto_gl_entries e join public.pronto_gl_lines l on l.business_id=e.business_id and l.entry_id=e.id
  where e.business_id=p_business and e.entry_date<=p_to and (p_branch is null or e.branch_id=p_branch) and coalesce(pronto_private.branch_allowed(p_business,e.branch_id),false)
  group by l.account_code
 )
 select coalesce(jsonb_agg(jsonb_build_object('code',a.code,'name',a.name,'opening_debit',coalesce(m.od,0),'opening_credit',coalesce(m.oc,0),'period_debit',coalesce(m.md,0),'period_credit',coalesce(m.mc,0))), '[]'::jsonb)
 into amounts from public.pronto_gl_accounts a left join movements m on m.account_code=a.code
 where a.business_id=p_business and (a.postable or m.account_code is not null);
 select count(*) into entries from public.pronto_gl_entries e where e.business_id=p_business and e.entry_date<=p_to and (p_branch is null or e.branch_id=p_branch) and coalesce(pronto_private.branch_allowed(p_business,e.branch_id),false);
 select coalesce((select enabled from public.pronto_gl_posting_config where business_id=p_business),false) into active_config;
 result:=pronto_private.gl_trial_compute(amounts,p_include_zero);
 return result||jsonb_build_object('business_id',p_business,'kind','trial_balance','from',p_from,'to',p_to,'branch_id',p_branch,'branch_name',branch_name,'include_zero',p_include_zero,'regime',plan.regime,'template_version',plan.template_version,'currency','MZN','entry_count',entries,'posting_enabled',active_config,'preparation_only',true,'complete',true);
end $$;
revoke all on function public.pronto_gl_trial_balance(uuid,date,date,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.pronto_gl_trial_balance(uuid,date,date,uuid,boolean) to authenticated;
comment on function public.pronto_gl_trial_balance(uuid,date,date,uuid,boolean) is 'Analytical trial balance in integer cents, direct account movements only (no duplicate parent rollups), includes historic posted amounts before date range, no invented opening balances. Preparation report.';
