-- Additive priority-aware kitchen pagination. The original FIFO endpoints remain
-- available to older clients; both APIs keep the existing kitchen permissions.
create function public.pronto_kitchen_eta_queue(
 p_business uuid,p_branch uuid,p_after_time timestamptz,p_after_id uuid,
 p_after_priority integer default null,p_after_state text default null
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare allowed uuid[]; cursor_state integer; cursor_priority integer;
begin
 perform pronto_private.require_kitchen(p_business);
 if num_nonnulls(p_after_time,p_after_id,p_after_priority,p_after_state) not in (0,4)
  or (p_after_state is not null and p_after_state not in ('preparing','queued'))
  or (p_after_priority is not null and p_after_priority not between -10 and 10)
  or (p_after_state='preparing' and p_after_priority<>0) then
  raise exception 'kitchen_cursor_invalid' using errcode='22023';
 end if;
 cursor_state:=case when p_after_state='preparing' then 0 else 1 end;
 cursor_priority:=-p_after_priority;
 select allowed_branch_ids into allowed from public.pronto_memberships
 where business_id=p_business and user_id=(select auth.uid());
 if p_branch is not null and not exists(select 1 from public.pronto_branches b
  where b.id=p_branch and b.business_id=p_business and b.active and (allowed is null or b.id=any(allowed))) then
  raise exception 'kitchen_access_denied' using errcode='42501';
 end if;
 return (
  with allowed_branches as materialized (
   select b.id,b.name from public.pronto_branches b
   where b.business_id=p_business and b.active and (allowed is null or b.id=any(allowed))
  ), ordered_items as materialized (
   select i.id,i.tab_id,b.id as branch_id,b.name as branch_name,
    coalesce(m.name,t.customer_label) as order_label,i.product_name,i.quantity,i.unit,
    i.kitchen_note,i.service_sector,i.delivered_at,i.counter_status,
    case when i.guest_order_id is not null then 'qr' else 'staff' end as source,
    i.kitchen_status,i.added_at,i.kitchen_started_at,i.kitchen_ready_at,
    null::timestamptz as kitchen_cancelled_at,i.cancel_reason,
    i.eta_priority,i.eta_priority_revision,i.guest_order_id,i.guest_line_index,
    case when i.kitchen_status='preparing' then 0 else 1 end as sort_state,
    case when i.kitchen_status='preparing' then 0 else -i.eta_priority end as sort_priority
   from pronto_private.restaurant_tab_items i
   join pronto_private.restaurant_tabs t on t.id=i.tab_id and t.business_id=p_business and t.state='open'
   join allowed_branches b on b.id=t.branch_id
   left join pronto_private.restaurant_tables m on m.id=t.table_id
   where (p_branch is null or t.branch_id=p_branch) and coalesce(i.service_sector,'kitchen')='kitchen'
    and i.kitchen_status in ('queued','preparing') and i.counter_status is distinct from 'cancelled'
  ), page as materialized (
   select * from ordered_items
   where p_after_time is null or (sort_state,sort_priority,added_at,id)>(cursor_state,cursor_priority,p_after_time,p_after_id)
   order by sort_state,sort_priority,added_at,id limit 51
  ), visible as materialized (
   select * from page order by sort_state,sort_priority,added_at,id limit 50
  )
  select jsonb_build_object(
   'branches',coalesce((select jsonb_agg(to_jsonb(b) order by b.name,b.id) from allowed_branches b),'[]'::jsonb),
   'orders',coalesce((select jsonb_agg((to_jsonb(v)-'sort_state'-'sort_priority'-'guest_order_id'-'guest_line_index')||
    jsonb_build_object('extras',coalesce((select jsonb_agg(jsonb_build_object('name',e->>'name','quantity',e->'quantity') order by ord)
     from pronto_private.restaurant_guest_orders o
     cross join lateral jsonb_array_elements(o.items->v.guest_line_index->'extras') with ordinality ex(e,ord)
     where o.id=v.guest_order_id),'[]'::jsonb))
    order by v.sort_state,v.sort_priority,v.added_at,v.id) from visible v),'[]'::jsonb),
   'has_more',(select count(*)>50 from page),
   'next_cursor',case when (select count(*)>50 from page) then (
    select jsonb_build_object('time',added_at,'id',id,'priority',-sort_priority,'state',kitchen_status)
    from visible order by sort_state desc,sort_priority desc,added_at desc,id desc limit 1) else null end)
 );
end $$;
revoke all on function public.pronto_kitchen_eta_queue(uuid,uuid,timestamptz,uuid,integer,text) from public,anon,authenticated;
grant execute on function public.pronto_kitchen_eta_queue(uuid,uuid,timestamptz,uuid,integer,text) to authenticated;

notify pgrst,'reload schema';
