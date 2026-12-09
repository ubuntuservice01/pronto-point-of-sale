-- Phase 13.1 candidate: branch-scoped restaurant operational reporting.
-- Read-only aggregation. Independent of uninstalled Phase 12.3.
create function public.pronto_restaurant_reports(p_business uuid,p_branch uuid,p_start date,p_end date)
returns jsonb language plpgsql stable security definer set search_path to '' as $fn$
declare actor uuid:=auth.uid(); role_name text; lo timestamptz; hi timestamptz;
 totals jsonb; by_day jsonb; by_table jsonb; kitchen jsonb; orders jsonb;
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
 return jsonb_build_object('business_id',p_business,'branch_id',p_branch,'start',p_start,'end',p_end,
 'timezone','Africa/Maputo','generated_at',now(),'totals',totals,'by_day',by_day,'by_table',by_table,
 'table_limit',200,'kitchen',kitchen,'qr_orders',orders,'scope','operational_non_fiscal');
end $fn$;
revoke all on function public.pronto_restaurant_reports(uuid,uuid,date,date) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_reports(uuid,uuid,date,date) to authenticated;
