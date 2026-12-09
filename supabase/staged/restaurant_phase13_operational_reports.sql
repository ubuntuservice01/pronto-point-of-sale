-- Phase 13.1 candidate: branch-scoped restaurant operational reporting.
-- Read-only aggregation. Independent of uninstalled Phase 12.3.
create function public.pronto_restaurant_reports(p_business uuid,p_branch uuid,p_start date,p_end date)
returns jsonb language plpgsql stable security definer set search_path to '' as $fn$
declare actor uuid:=auth.uid(); role_name text; lo timestamptz; hi timestamptz;
 totals jsonb; by_day jsonb; by_table jsonb; kitchen jsonb; orders jsonb;
 by_hour jsonb; by_product jsonb; by_sector jsonb; by_staff jsonb; loyalty jsonb;
begin
 if actor is null or p_business is null or p_branch is null then raise exception 'restaurant_report_access_denied' using errcode='42501'; end if;
 role_name:=pronto_private.restaurant_role(p_business,p_branch);
 if role_name not in ('owner','manager') or role_name is null or not exists(
  select 1 from public.pronto_businesses b where b.id=p_business and b.business_type='restaurant'
 ) then raise exception 'restaurant_report_access_denied' using errcode='42501'; end if;
 if p_start is null or p_end is null or not isfinite(p_start) or not isfinite(p_end)
 or p_end<p_start or p_end-p_start>92 or p_end>(now() at time zone 'Africa/Maputo')::date then
  raise exception 'restaurant_report_period_invalid' using errcode='22023'; end if;
 lo:=p_start::timestamp at time zone 'Africa/Maputo';
 hi:=(p_end+1)::timestamp at time zone 'Africa/Maputo';
 -- Gross original commercial value by date of sale, including subsequently
 -- refunded sales. Refunds are confirmed return headers dated in this period,
 -- including returns of earlier sales. No claim of certified fiscal totals.
 select jsonb_build_object(
  'paid_tabs',count(*),'gross_sales_cents',coalesce(sum(s.total_cents),0),
  'average_ticket_cents',round(avg(s.total_cents)),
  'with_table',count(*) filter(where t.table_id is not null),
  'without_table',count(*) filter(where t.table_id is null)
 ) into totals from pronto_private.restaurant_tabs t join public.pronto_sales s
 on s.id=t.sale_id and s.business_id=t.business_id and s.branch_id=t.branch_id
 where t.business_id=p_business and t.branch_id=p_branch and t.state='paid'
  and s.created_at>=lo and s.created_at<hi;
 totals:=totals||jsonb_build_object('confirmed_returns_cents',(
  select coalesce(sum(h.amount_cents),0) from public.pronto_return_headers h
  join pronto_private.restaurant_tabs t on t.sale_id=h.sale_id and t.business_id=h.business_id and t.branch_id=h.branch_id
  where h.business_id=p_business and h.branch_id=p_branch and h.created_at>=lo and h.created_at<hi
 ),'opened_tabs',(
  select count(*) from pronto_private.restaurant_tabs t where t.business_id=p_business and t.branch_id=p_branch and t.opened_at>=lo and t.opened_at<hi
 ),'cancelled_tabs',(
  select count(*) from pronto_private.restaurant_tabs t where t.business_id=p_business and t.branch_id=p_branch and t.state='cancelled' and t.closed_at>=lo and t.closed_at<hi
 ));
 select coalesce(jsonb_agg(to_jsonb(q) order by q.day),'[]') into by_day from (
  select (s.created_at at time zone 'Africa/Maputo')::date day,count(*) paid_tabs,sum(s.total_cents) gross_sales_cents
  from pronto_private.restaurant_tabs t join public.pronto_sales s on s.id=t.sale_id and s.business_id=t.business_id and s.branch_id=t.branch_id
  where t.business_id=p_business and t.branch_id=p_branch and t.state='paid' and s.created_at>=lo and s.created_at<hi
  group by 1
 ) q;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.gross_sales_cents desc,q.table_id),'[]') into by_table from (
  select t.table_id,coalesce(m.name,'Sem mesa') table_name,count(*) paid_tabs,sum(s.total_cents) gross_sales_cents,
  round(avg(extract(epoch from(t.closed_at-t.opened_at))/60) filter(where t.closed_at>=t.opened_at),1) average_visit_minutes
  from pronto_private.restaurant_tabs t join public.pronto_sales s on s.id=t.sale_id and s.business_id=t.business_id and s.branch_id=t.branch_id
  left join pronto_private.restaurant_tables m on m.id=t.table_id and m.business_id=t.business_id and m.branch_id=t.branch_id
  where t.business_id=p_business and t.branch_id=p_branch and t.state='paid' and s.created_at>=lo and s.created_at<hi
  group by t.table_id,m.name order by sum(s.total_cents) desc,t.table_id limit 200
 ) q;
 -- Actual preparation duration only; missing or inconsistent timestamps are
 -- excluded from the duration sample and reported separately.
 select jsonb_build_object('ready_lines',count(*),'timed_lines',count(*) filter(where i.kitchen_started_at is not null and i.kitchen_ready_at>=i.kitchen_started_at),
  'average_minutes',round(avg(extract(epoch from(i.kitchen_ready_at-i.kitchen_started_at))/60) filter(where i.kitchen_started_at is not null and i.kitchen_ready_at>=i.kitchen_started_at),1)
 ) into kitchen from pronto_private.restaurant_tab_items i join pronto_private.restaurant_tabs t on t.id=i.tab_id
 where t.business_id=p_business and t.branch_id=p_branch and i.kitchen_ready_at>=lo and i.kitchen_ready_at<hi
 and i.kitchen_status is distinct from 'cancelled' and i.counter_status is distinct from 'cancelled';
 -- Cohort by submission date: status at query time, not historical status.
 -- No customer names, telephone numbers or session credentials leave the server.
 select jsonb_build_object('submitted',count(*),
 'accepted',count(*) filter(where o.status='accepted'),
 'partially_accepted',count(*) filter(where o.status='partially_accepted'),
 'rejected',count(*) filter(where o.status='rejected'),
 'pending',count(*) filter(where o.status='pending'),
 'other',count(*) filter(where o.status not in ('accepted','partially_accepted','rejected','pending')),
 'timed_decisions',count(*) filter(where o.decided_at>=o.created_at),
 'average_decision_minutes',round(avg(extract(epoch from(o.decided_at-o.created_at))/60) filter(where o.decided_at>=o.created_at),1)
 ) into orders from pronto_private.restaurant_guest_orders o
 where o.business_id=p_business and o.branch_id=p_branch and o.created_at>=lo and o.created_at<hi;
 -- Time of payment, not necessarily time of arrival or peak occupancy.
 select coalesce(jsonb_agg(to_jsonb(q) order by q.hour),'[]') into by_hour from (
  select extract(hour from s.created_at at time zone 'Africa/Maputo')::int hour,count(*) paid_tabs,
  sum(s.total_cents) gross_sales_cents
  from pronto_private.restaurant_tabs t join public.pronto_sales s
   on s.id=t.sale_id and s.business_id=t.business_id and s.branch_id=t.branch_id
  where t.business_id=p_business and t.branch_id=p_branch and t.state='paid'
   and s.created_at>=lo and s.created_at<hi group by 1
 ) q;
 -- Use paid commercial lines; never attribute the entire sale to each item.
 select coalesce(jsonb_agg(to_jsonb(q) order by q.gross_line_cents desc,q.product_id),'[]') into by_product from (
  select i.product_id,coalesce(p.name,'Produto histórico') product_name,sum(i.qty) quantity,
   sum(i.line_total_cents) gross_line_cents
  from pronto_private.restaurant_tabs t join public.pronto_sales s
   on s.id=t.sale_id and s.business_id=t.business_id and s.branch_id=t.branch_id
  join public.pronto_sale_items i on i.sale_id=s.id and i.business_id=s.business_id
  left join public.pronto_products p on p.id=i.product_id and p.business_id=t.business_id and p.branch_id=t.branch_id
  where t.business_id=p_business and t.branch_id=p_branch and t.state='paid'
   and s.created_at>=lo and s.created_at<hi group by i.product_id,p.name
  order by sum(i.line_total_cents) desc,i.product_id limit 200
 ) q;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.sector),'[]') into by_sector from (
  select coalesce(i.service_sector,'unspecified') sector,count(*) ready_lines,
   count(*) filter(where i.kitchen_started_at is not null and i.kitchen_ready_at>=i.kitchen_started_at) timed_lines,
   round(avg(extract(epoch from(i.kitchen_ready_at-i.kitchen_started_at))/60)
    filter(where i.kitchen_started_at is not null and i.kitchen_ready_at>=i.kitchen_started_at),1) average_minutes
  from pronto_private.restaurant_tab_items i join pronto_private.restaurant_tabs t on t.id=i.tab_id
  where t.business_id=p_business and t.branch_id=p_branch and i.kitchen_ready_at>=lo and i.kitchen_ready_at<hi
   and i.kitchen_status is distinct from 'cancelled' and i.counter_status is distinct from 'cancelled' group by 1
 ) q;
 -- Each metric is attributed to its own recorded actor and event date.
 -- kitchen_updated_by is NOT guaranteed to be the original cook: do not
 -- misattribute historic preparation times to an individual.
 select coalesce(jsonb_agg(to_jsonb(q) order by q.paid_cents desc,q.user_id),'[]') into by_staff from (
  with events as (
   select s.seller_id user_id,1 paid_tabs,s.total_cents paid_cents,0 added_lines,0 delivered_lines,0 cancelled_lines
   from pronto_private.restaurant_tabs t join public.pronto_sales s
    on s.id=t.sale_id and s.business_id=t.business_id and s.branch_id=t.branch_id
   where t.business_id=p_business and t.branch_id=p_branch and t.state='paid' and s.created_at>=lo and s.created_at<hi
   union all
   select i.added_by,0,0,1,0,0 from pronto_private.restaurant_tab_items i join pronto_private.restaurant_tabs t on t.id=i.tab_id
    where t.business_id=p_business and t.branch_id=p_branch and i.added_at>=lo and i.added_at<hi
   union all
   select i.delivered_by,0,0,0,1,0 from pronto_private.restaurant_tab_items i join pronto_private.restaurant_tabs t on t.id=i.tab_id
    where t.business_id=p_business and t.branch_id=p_branch and i.delivered_at>=lo and i.delivered_at<hi
   union all
   select i.cancelled_by,0,0,0,0,1 from pronto_private.restaurant_tab_items i join pronto_private.restaurant_tabs t on t.id=i.tab_id
    where t.business_id=p_business and t.branch_id=p_branch and i.counter_status='cancelled'
     and coalesce(i.cancel_reviewed_at,i.cancel_requested_at)>=lo and coalesce(i.cancel_reviewed_at,i.cancel_requested_at)<hi
  )
  select e.user_id,coalesce(nullif(p.display_name,''),'Colaborador sem nome') staff_name,
   sum(e.paid_tabs) paid_tabs,sum(e.paid_cents) paid_cents,sum(e.added_lines) added_lines,
   sum(e.delivered_lines) delivered_lines,sum(e.cancelled_lines) cancelled_lines
  from events e left join public.pronto_profiles p on p.user_id=e.user_id
  where e.user_id is not null group by e.user_id,p.display_name order by sum(e.paid_cents) desc,e.user_id limit 200
 ) q;
 -- Count recorded loyalty visits, not unidentified guests. A first visit
 -- means first recorded visit at this branch; no cross-branch history leaks.
 with visits as (
  select v.member_id,count(*) visit_count,sum(v.eligible_cents) eligible_cents,
   not exists(select 1 from pronto_private.loyalty_visits prior
    where prior.business_id=p_business and prior.branch_id=p_branch and prior.member_id=v.member_id and prior.paid_at<lo) new_to_branch
  from pronto_private.loyalty_visits v
  where v.business_id=p_business and v.branch_id=p_branch and v.paid_at>=lo and v.paid_at<hi
  group by v.member_id
 )
 select jsonb_build_object('identified_members',count(*),'new_to_branch',count(*) filter(where new_to_branch),
  'returning_to_branch',count(*) filter(where not new_to_branch),'repeat_in_period',count(*) filter(where visit_count>1),
  'recorded_visits',coalesce(sum(visit_count),0),'eligible_cents',coalesce(sum(eligible_cents),0),
  'average_eligible_cents',round(avg(eligible_cents))) into loyalty from visits;
 loyalty:=loyalty||jsonb_build_object(
  'points_granted', (select coalesce(sum(l.points_delta),0) from pronto_private.loyalty_ledger l
   join pronto_private.loyalty_visits v on v.id=l.completed_visit_id and v.business_id=l.business_id and v.member_id=l.member_id
   where v.business_id=p_business and v.branch_id=p_branch and l.kind='grant' and l.created_at>=lo and l.created_at<hi),
  'points_consumed',(select coalesce(sum(-l.points_delta),0) from pronto_private.loyalty_ledger l
   join pronto_private.loyalty_redemptions r on r.id=l.redemption_id and r.business_id=l.business_id and r.member_id=l.member_id
   join pronto_private.restaurant_tabs t on t.id=r.tab_id and t.business_id=r.business_id
   where t.business_id=p_business and t.branch_id=p_branch and l.kind='consume' and l.created_at>=lo and l.created_at<hi),
  'reward_requests',(select count(*) from pronto_private.loyalty_reward_requests r where r.business_id=p_business and r.branch_id=p_branch and r.created_at>=lo and r.created_at<hi),
  'fulfilled_rewards',(select count(*) from pronto_private.loyalty_redemptions r join pronto_private.restaurant_tabs t on t.id=r.tab_id and t.business_id=r.business_id
   where t.business_id=p_business and t.branch_id=p_branch and r.fulfilled_at>=lo and r.fulfilled_at<hi),
  'financial_impact_available',false,'campaign_attribution_available',false
 );
 return jsonb_build_object('business_id',p_business,'branch_id',p_branch,'start',p_start,'end',p_end,
 'timezone','Africa/Maputo','generated_at',now(),'totals',totals,'by_day',by_day,'by_table',by_table,
 'table_limit',200,'kitchen',kitchen,'qr_orders',orders,'by_hour',by_hour,'by_product',by_product,'by_sector',by_sector,'by_staff',by_staff,'loyalty',loyalty,'scope','operational_non_fiscal');
end $fn$;
revoke all on function public.pronto_restaurant_reports(uuid,uuid,date,date) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_reports(uuid,uuid,date,date) to authenticated;
