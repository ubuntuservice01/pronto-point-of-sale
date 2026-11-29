-- Read the existing transaction records so historical activity is included.
create function pronto_private.operations_dashboard(
 p_business uuid,p_branch uuid,p_start date,p_end date,p_category text,
 p_before_at timestamptz,p_before_key text
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 v_role text:=pronto_private.member_role(p_business);
 v_today date:=(now() at time zone 'Africa/Maputo')::date;
 v_start timestamptz;
 v_end timestamptz;
 v_page_size constant integer:=30;
begin
 if coalesce(v_role,'') not in ('owner','manager') then
  raise exception 'operations_access_denied' using errcode='42501';
 end if;
 if p_branch is not null and not exists(select 1 from public.pronto_branches b
  where b.business_id=p_business and b.id=p_branch
   and (v_role='owner' or pronto_private.branch_allowed(p_business,b.id))) then
  raise exception 'operations_branch_denied' using errcode='42501';
 end if;
 if p_start is null or p_end is null or not isfinite(p_start) or not isfinite(p_end)
  or p_start<date '2000-01-01' or p_end>v_today or p_end-p_start not between 0 and 30 then
  raise exception 'operations_invalid_period' using errcode='22023';
 end if;
 if p_category is null or p_category not in ('all','sales','cash','stock','finance','restaurant')
  or (p_before_at is null)<>(p_before_key is null)
  or (p_before_key is not null and length(p_before_key)>90) then
  raise exception 'operations_invalid_filter' using errcode='22023';
 end if;
 v_start:=p_start::timestamp at time zone 'Africa/Maputo';
 v_end:=(p_end+1)::timestamp at time zone 'Africa/Maputo';

 return (
  with allowed as materialized (
   select b.id,b.name,b.active from public.pronto_branches b
   where b.business_id=p_business and (v_role='owner' or pronto_private.branch_allowed(p_business,b.id))
  ), scope as materialized (
   select * from allowed where p_branch is null or id=p_branch
  ), events(category,kind,id,at,branch_id,actor_id,amount_cents,detail) as (
   select 'sales','sale',s.id,s.created_at,s.branch_id,s.seller_id,s.total_cents,null::text
   from public.pronto_sales s join scope b on b.id=s.branch_id
   where p_category in ('all','sales') and s.business_id=p_business and s.created_at>=v_start and s.created_at<v_end
   union all
   select 'sales','return',r.id,r.created_at,r.branch_id,r.actor_id,r.amount_cents,null
   from public.pronto_return_headers r join scope b on b.id=r.branch_id
   where p_category in ('all','sales') and r.business_id=p_business and r.created_at>=v_start and r.created_at<v_end
   union all
   select 'sales','legacy_return',r.id,r.created_at,s.branch_id,r.actor_id,r.total_cents,null
   from public.pronto_refunds r join public.pronto_sales s on s.id=r.sale_id and s.business_id=r.business_id
   join scope b on b.id=s.branch_id
   where p_category in ('all','sales') and r.business_id=p_business and r.created_at>=v_start and r.created_at<v_end
   union all
   select 'cash',x.kind,s.id,x.at,s.branch_id,x.actor,x.amount,s.device_id
   from public.pronto_cash_sessions s join scope b on b.id=s.branch_id
   cross join lateral (values
    ('cash_open',s.opened_at,s.operator_id,s.opening_cash_cents),
    ('cash_close_requested',s.close_requested_at,s.close_requested_by,null::bigint),
    ('cash_close',s.closed_at,coalesce(s.closed_by,s.emergency_closed_by,s.operator_id),s.counted_cash_cents)
   ) x(kind,at,actor,amount)
   where p_category in ('all','cash') and s.business_id=p_business and x.at>=v_start and x.at<v_end
   union all
   select 'cash',case when m.direction='in' then 'cash_in' else 'cash_out' end,
    m.id,m.created_at,s.branch_id,m.actor_id,m.amount_cents,s.device_id
   from public.pronto_cash_movements m
   join public.pronto_cash_sessions s on s.id=m.session_id and s.business_id=m.business_id
   join scope b on b.id=s.branch_id
   where p_category in ('all','cash') and m.business_id=p_business and m.created_at>=v_start and m.created_at<v_end
   union all
   select 'cash',x.kind,h.session_id,x.at,h.branch_id,x.actor,null,h.terminal
   from pronto_private.shift_handovers h join scope b on b.id=h.branch_id
   cross join lateral (values
    ('shift_submitted',h.submitted_at,h.outgoing_id),('shift_received',h.received_at,h.incoming_id)
   ) x(kind,at,actor)
   where p_category in ('all','cash') and h.business_id=p_business and x.at>=v_start and x.at<v_end
   union all
   select 'stock',x.kind,t.id,x.at,coalesce(b.id,other.id),
    case when actor_branch.id is not null then x.actor end,null,
    case when route_src.id is not null and route_dst.id is not null then route_src.name||' → '||route_dst.name end
   from public.pronto_stock_transfers t
   cross join lateral (values
    ('transfer_sent',t.created_at,t.sent_by,t.source_branch_id,t.target_branch_id),
    ('transfer_received',t.received_at,t.received_by,t.target_branch_id,t.source_branch_id),
    ('transfer_cancelled',t.cancelled_at,t.cancelled_by,t.source_branch_id,t.target_branch_id)
   ) x(kind,at,actor,branch,other_branch)
   left join scope b on b.id=x.branch left join scope other on other.id=x.other_branch
   left join allowed actor_branch on actor_branch.id=x.branch
   left join allowed route_src on route_src.id=t.source_branch_id
   left join allowed route_dst on route_dst.id=t.target_branch_id
   where p_category in ('all','stock') and t.business_id=p_business
    and (b.id is not null or other.id is not null) and x.at>=v_start and x.at<v_end
   union all
   select 'stock','restock_requested',r.id,r.created_at,coalesce(tgt.id,src.id),case when actor_branch.id is not null then r.requested_by end,null,r.product_name
   from pronto_private.restock_requests r
   left join scope src on src.id=r.source_branch_id left join scope tgt on tgt.id=r.target_branch_id
   left join allowed actor_branch on actor_branch.id=r.target_branch_id
   where p_category in ('all','stock') and r.business_id=p_business
    and (src.id is not null or tgt.id is not null) and r.created_at>=v_start and r.created_at<v_end
   union all
   select 'stock',case when a.event='stock.restock_approve' then 'restock_approved' else 'restock_rejected' end,
    a.id,a.created_at,b.id,a.actor_id,null,null
   from public.pronto_audit_events a join scope b on b.id::text=a.payload->>'branch_id'
   where p_category in ('all','stock') and a.business_id=p_business
    and a.event in ('stock.restock_approve','stock.restock_reject') and a.created_at>=v_start and a.created_at<v_end
   union all
   select 'stock',x.kind,i.id,x.at,i.branch_id,x.actor,null,i.product_name
   from pronto_private.stock_usage_incidents i join scope b on b.id=i.branch_id
   cross join lateral (values ('stock_usage_reported',i.created_at,i.reported_by),
    (case when i.status='approved' then 'stock_usage_approved' else 'stock_usage_rejected' end,i.reviewed_at,i.reviewed_by)
   ) x(kind,at,actor)
   where p_category in ('all','stock') and i.business_id=p_business and x.at>=v_start and x.at<v_end
   union all
   select 'stock','stock_adjusted',m.id,m.created_at,p.branch_id,m.actor_id,null,p.name
   from public.pronto_stock_movements m join public.pronto_products p on p.id=m.product_id and p.business_id=m.business_id
   join scope b on b.id=p.branch_id
   where p_category in ('all','stock') and m.business_id=p_business and m.kind='adjust'
    and m.created_at>=v_start and m.created_at<v_end
   union all
   select 'finance','purchase',p.id,p.created_at,p.branch_id,p.created_by,p.total_cents,null
   from public.pronto_purchases p join scope b on b.id=p.branch_id
   where p_category in ('all','finance') and p.business_id=p_business and p.created_at>=v_start and p.created_at<v_end
   union all
   select 'finance','expense',e.id,e.created_at,e.branch_id,e.operator_id,e.amount_cents,null
   from public.pronto_expenses e join scope b on b.id=e.branch_id
   where p_category in ('all','finance') and e.business_id=p_business and e.created_at>=v_start and e.created_at<v_end
   union all
   select 'finance','debt_payment',p.id,p.created_at,s.branch_id,p.operator_id,p.amount_cents,null
   from public.pronto_debt_payments p join public.pronto_cash_sessions s on s.id=p.session_id and s.business_id=p.business_id
   join scope b on b.id=s.branch_id
   where p_category in ('all','finance') and p.business_id=p_business and p.created_at>=v_start and p.created_at<v_end
   union all
   select 'restaurant',x.kind,t.id,x.at,t.branch_id,x.actor,null,m.name
   from pronto_private.restaurant_tabs t join scope b on b.id=t.branch_id
   left join pronto_private.restaurant_tables m on m.id=t.table_id
   left join public.pronto_sales sale on sale.id=t.sale_id and sale.business_id=t.business_id
   cross join lateral (values
    ('table_open',t.opened_at,t.opened_by),('bill_requested',t.bill_requested_at,t.bill_requested_by),
    (case when t.state='paid' then 'table_paid' else 'table_cancelled' end,t.closed_at,sale.seller_id)
   ) x(kind,at,actor)
   where p_category in ('all','restaurant') and t.business_id=p_business and x.at>=v_start and x.at<v_end
   union all
   select 'restaurant',x.kind,i.id,x.at,t.branch_id,x.actor,null,concat_ws(' · ',m.name,i.product_name)
   from pronto_private.restaurant_tab_items i
   join pronto_private.restaurant_tabs t on t.id=i.tab_id join scope b on b.id=t.branch_id
   left join pronto_private.restaurant_tables m on m.id=t.table_id
   cross join lateral (values
    ('order_sent',i.added_at,i.added_by),('order_preparing',i.kitchen_started_at,
     case when i.kitchen_status='preparing' then i.kitchen_updated_by end),
    ('order_ready',case when i.kitchen_status='ready' then i.kitchen_updated_at end,i.kitchen_updated_by),
    ('order_delivered',i.delivered_at,i.delivered_by),
    ('order_cancelled',case when i.counter_status='cancelled' then coalesce(i.cancel_reviewed_at,i.cancel_requested_at) end,
     coalesce(i.cancel_reviewed_by,i.cancelled_by))
   ) x(kind,at,actor)
   where p_category in ('all','restaurant') and t.business_id=p_business and x.at>=v_start and x.at<v_end
  ), keyed as (
   select e.*,e.kind||':'||e.id as key from events e
  ), page as materialized (
   select * from keyed
   where p_before_at is null or (at,key)<(p_before_at,p_before_key)
   order by at desc,key desc limit v_page_size+1
  ), feed as (
   select e.key,e.category,e.kind,e.at,e.id,b.name as branch_name,
    case when e.actor_id is not null then coalesce(nullif(btrim(p.display_name),''),'Operador') end as actor_name,
    e.amount_cents,e.detail
   from (select * from page order by at desc,key desc limit v_page_size) e
   join scope b on b.id=e.branch_id left join public.pronto_profiles p on p.user_id=e.actor_id
  )
  select jsonb_build_object(
   'as_of',now(), 'branches',coalesce((select jsonb_agg(to_jsonb(b) order by b.active desc,b.name,b.id) from allowed b),'[]'::jsonb),
   'events',coalesce((select jsonb_agg(to_jsonb(f) order by f.at desc,f.key desc) from feed f),'[]'::jsonb),
   'has_more',(select count(*)>v_page_size from page),
   'pending',jsonb_build_object(
    'cash_open',(select count(*) from public.pronto_cash_sessions s join scope b on b.id=s.branch_id
     where s.business_id=p_business and s.status='open'),
    'shift_pending',(select count(*) from pronto_private.shift_handovers h join scope b on b.id=h.branch_id
     where h.business_id=p_business and h.received_at is null),
    'transfers',(select count(*) from public.pronto_stock_transfers t where t.business_id=p_business and t.status='in_transit'
     and (exists(select 1 from scope b where b.id=t.source_branch_id) or exists(select 1 from scope b where b.id=t.target_branch_id))),
    'restock',(select count(*) from pronto_private.restock_requests r where r.business_id=p_business
     and r.transfer_id is null and r.rejected_by is null
     and (exists(select 1 from scope b where b.id=r.source_branch_id) or exists(select 1 from scope b where b.id=r.target_branch_id))),
    'stock_reviews',(select count(*) from pronto_private.stock_usage_incidents i join scope b on b.id=i.branch_id
     where i.business_id=p_business and i.status='pending'),
    'kitchen',(select count(*) from pronto_private.restaurant_tab_items i join pronto_private.restaurant_tabs t on t.id=i.tab_id
     join scope b on b.id=t.branch_id where t.business_id=p_business and t.state='open' and i.kitchen_status in ('queued','preparing')),
    'bills',(select count(*) from pronto_private.restaurant_tabs t join scope b on b.id=t.branch_id
     where t.business_id=p_business and t.state='open' and t.bill_requested_at is not null),
    'counter',(select count(*) from pronto_private.restaurant_tab_items i join pronto_private.restaurant_tabs t on t.id=i.tab_id
     join scope b on b.id=t.branch_id where t.business_id=p_business and t.state='open' and i.counter_status in ('pending','cancel_review'))
   )
  )
 );
end $$;
-- Only the authenticated API wrapper is callable by clients.
revoke all on function pronto_private.operations_dashboard(uuid,uuid,date,date,text,timestamptz,text)
 from public,anon,authenticated;

create function public.pronto_operations_dashboard(
 p_business uuid,p_branch uuid,p_start date,p_end date,p_category text,
 p_before_at timestamptz,p_before_key text
) returns jsonb language sql stable security definer set search_path='' as $$
 select pronto_private.operations_dashboard(p_business,p_branch,p_start,p_end,p_category,p_before_at,p_before_key)
$$;
revoke all on function public.pronto_operations_dashboard(uuid,uuid,date,date,text,timestamptz,text)
 from public,anon,authenticated;
grant execute on function public.pronto_operations_dashboard(uuid,uuid,date,date,text,timestamptz,text) to authenticated;
