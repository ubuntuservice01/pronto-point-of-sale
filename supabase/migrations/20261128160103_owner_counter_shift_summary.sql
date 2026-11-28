-- Owner-only operating report over the existing sales, cash and handover records.
create index if not exists pronto_closed_cash_by_business_date
 on public.pronto_cash_sessions(business_id,closed_at desc,id desc) where status='closed';
create index if not exists pronto_sales_by_cash_session
 on public.pronto_sales(business_id,session_id) where session_id is not null;

create function public.pronto_owner_counter_shift_summary(
 p_business uuid,p_branch uuid,p_start date,p_end date,p_page integer
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 v_start timestamptz; v_end timestamptz; v_page_size constant integer:=25;
begin
 if coalesce(pronto_private.member_role(p_business),'')<>'owner' then
  raise exception 'counter_summary_owner_required' using errcode='42501';
 end if;
 if p_branch is not null and not exists(select 1 from public.pronto_branches b
  where b.business_id=p_business and b.id=p_branch) then
  raise exception 'counter_summary_branch_denied' using errcode='42501';
 end if;
 if p_start is null or p_end is null or not isfinite(p_start) or not isfinite(p_end)
  or p_start<date '2000-01-01' or p_end>=(now() at time zone 'Africa/Maputo')::date+1
  or p_end-p_start not between 0 and 30 or p_page is null or p_page<0
  or p_page>2147483647/v_page_size then
  raise exception 'counter_summary_invalid_period' using errcode='22023';
 end if;
 v_start:=p_start::timestamp at time zone 'Africa/Maputo';
 v_end:=(p_end+1)::timestamp at time zone 'Africa/Maputo';

 return (
  with closed_sessions as materialized (
   select s.id,s.branch_id,s.opened_at,s.closed_at,s.device_id,s.operator_id,s.counted_cash_cents,
    coalesce(s.expected_at_close_cents,s.emergency_expected_cash_cents) as saved_expected
   from public.pronto_cash_sessions s
   where s.business_id=p_business and s.status='closed'
    and s.closed_at>=v_start and s.closed_at<v_end
    and (p_branch is null or s.branch_id=p_branch)
  ), page_sessions as (
   select * from closed_sessions order by closed_at desc,id desc
   limit v_page_size offset p_page*v_page_size
  ), rows as (
   select s.id,s.branch_id,b.name as branch_name,s.device_id as terminal,
    s.opened_at,s.closed_at,coalesce(pr.display_name,'Operador') as operator_name,
    sales.sales_count,sales.sales_cents,
    coalesce(s.saved_expected,(pronto_private.cash_totals(p_business,s.id)->>'expected_cash_cents')::bigint) as expected_cash_cents,
    s.counted_cash_cents,
    case when h.session_id is null then 'unrecorded'
      when h.received_at is null then 'pending'
      when h.receipt_issue is not null then 'issue'
      else 'received' end as handover_status,
    h.receipt_issue,
    coalesce(differences.items,'[]'::jsonb) as stock_differences
   from page_sessions s
   join public.pronto_branches b on b.id=s.branch_id and b.business_id=p_business
   left join public.pronto_profiles pr on pr.user_id=s.operator_id
   left join pronto_private.shift_handovers h on h.session_id=s.id
    and h.business_id=p_business and h.branch_id=s.branch_id
   cross join lateral (
    select count(*) as sales_count,coalesce(sum(a.total_cents),0) as sales_cents
    from public.pronto_sales a
    where a.business_id=p_business and a.session_id=s.id and a.branch_id=s.branch_id
   ) sales
   left join lateral (
    select jsonb_agg(x.item order by x.position) as items
    from jsonb_array_elements(h.stock_counts) with ordinality as x(item,position)
    where (x.item->>'counted')::numeric<>(x.item->>'expected')::numeric
   ) differences on true
  ), sales_without_shift as (
   select count(*) as sales_count,coalesce(sum(a.total_cents),0) as sales_cents
   from public.pronto_sales a
   where a.business_id=p_business and a.session_id is null
    and a.created_at>=v_start and a.created_at<v_end
    and (p_branch is null or a.branch_id=p_branch)
  )
  select jsonb_build_object(
   'branches',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'active',b.active)
    order by b.name,b.id) from public.pronto_branches b where b.business_id=p_business),'[]'::jsonb),
   'total', (select count(*) from closed_sessions),
   'page',p_page,
   'page_size',v_page_size,
   'rows',coalesce((select jsonb_agg(to_jsonb(r) order by r.closed_at desc,r.id desc) from rows r),'[]'::jsonb),
   'sales_without_shift',(select to_jsonb(a) from sales_without_shift a))
 );
end $$;
revoke all on function public.pronto_owner_counter_shift_summary(uuid,uuid,date,date,integer)
 from public,anon,authenticated;
grant execute on function public.pronto_owner_counter_shift_summary(uuid,uuid,date,date,integer) to authenticated;
