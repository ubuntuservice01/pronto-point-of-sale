alter table pronto_private.restaurant_tab_items
 add column kitchen_started_at timestamptz,
 drop constraint restaurant_tab_items_kitchen_status_check,
 add constraint restaurant_tab_items_kitchen_status_check
  check(kitchen_status in ('queued','preparing','ready','cancelled'));

-- An old ready item only has its finish time. Recover the start for active items
-- whose last transition was the start of preparation.
update pronto_private.restaurant_tab_items set kitchen_started_at=kitchen_updated_at
 where kitchen_status='preparing' and kitchen_updated_at is not null;

create function pronto_private.record_kitchen_preparation_start()
returns trigger language plpgsql set search_path='' as $$
begin
 if old.kitchen_status='queued' and new.kitchen_status='preparing' then
  new.kitchen_started_at:=new.kitchen_updated_at;
 end if;
 return new;
end $$;
revoke all on function pronto_private.record_kitchen_preparation_start() from public,anon,authenticated;

create trigger restaurant_kitchen_preparation_start before update of kitchen_status
 on pronto_private.restaurant_tab_items for each row
 execute function pronto_private.record_kitchen_preparation_start();

create index restaurant_kitchen_items_by_tab_time
 on pronto_private.restaurant_tab_items(tab_id,added_at,id) where kitchen_status is not null;

create function pronto_private.kitchen_orders(
 p_business uuid,p_branch uuid,p_after_time timestamptz,p_after_id uuid,p_today boolean
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 v_allowed uuid[];
 v_date date:=(now() at time zone 'Africa/Maputo')::date;
 v_start timestamptz:=v_date::timestamp at time zone 'Africa/Maputo';
 v_end timestamptz:=(v_date+1)::timestamp at time zone 'Africa/Maputo';
begin
 perform pronto_private.require_kitchen(p_business);
 if (p_after_time is null)<>(p_after_id is null) then
  raise exception 'kitchen_cursor_invalid' using errcode='22023';
 end if;
 select allowed_branch_ids into v_allowed from public.pronto_memberships
 where business_id=p_business and user_id=(select auth.uid());
 if p_branch is not null and not exists(select 1 from public.pronto_branches b
  where b.id=p_branch and b.business_id=p_business and b.active and (v_allowed is null or b.id=any(v_allowed))) then
  raise exception 'kitchen_access_denied' using errcode='42501';
 end if;
 return (
  with allowed_branches as materialized (
   select b.id,b.name from public.pronto_branches b
   where b.business_id=p_business and b.active and (v_allowed is null or b.id=any(v_allowed))
  ), orders as not materialized (
   select i.id,i.tab_id,b.id as branch_id,b.name as branch_name,
    coalesce(m.name,t.customer_label) as order_label,i.product_name,i.quantity,i.unit,
    i.kitchen_note,case when t.state='cancelled' or i.counter_status='cancelled'
     then 'cancelled' else i.kitchen_status end as kitchen_status,
    i.added_at,i.kitchen_started_at,
    case when i.kitchen_status='ready' then i.kitchen_updated_at end as kitchen_ready_at,
    case when i.kitchen_status='cancelled' then i.kitchen_updated_at
     when i.counter_status='cancelled' then coalesce(i.cancel_reviewed_at,i.cancel_requested_at)
     when t.state='cancelled' then t.closed_at end as kitchen_cancelled_at,
    i.cancel_reason
   from pronto_private.restaurant_tab_items i
   join pronto_private.restaurant_tabs t on t.id=i.tab_id and t.business_id=p_business
   join allowed_branches b on b.id=t.branch_id
   left join pronto_private.restaurant_tables m on m.id=t.table_id
   where (p_branch is null or t.branch_id=p_branch) and i.kitchen_status is not null
    and (case when p_today then i.added_at>=v_start and i.added_at<v_end
     else t.state='open' and i.kitchen_status in ('queued','preparing')
      and i.counter_status is distinct from 'cancelled' end)
  ), page as materialized (
   select * from orders
   where p_after_time is null or (added_at,id)>(p_after_time,p_after_id)
   order by added_at,id limit 51
  )
  select jsonb_build_object(
   'branches',coalesce((select jsonb_agg(to_jsonb(b) order by b.name,b.id) from allowed_branches b),'[]'::jsonb),
   'orders',coalesce((select jsonb_agg(to_jsonb(p) order by p.added_at,p.id)
    from (select * from page order by added_at,id limit 50) p),'[]'::jsonb),
   'has_more',(select count(*)>50 from page),
   'date',case when p_today then v_date end,
   'counts',case when p_today then (
    select jsonb_build_object('total',count(*),
     'queued',count(*) filter (where kitchen_status='queued'),
     'preparing',count(*) filter (where kitchen_status='preparing'),
     'ready',count(*) filter (where kitchen_status='ready'),
     'cancelled',count(*) filter (where kitchen_status='cancelled'))
    from orders) end)
 );
end $$;
revoke all on function pronto_private.kitchen_orders(uuid,uuid,timestamptz,uuid,boolean) from public,anon,authenticated;

create or replace function public.pronto_kitchen_queue(
 p_business uuid,p_branch uuid,p_after_time timestamptz,p_after_id uuid
) returns jsonb language sql stable security definer set search_path='' as $$
 select pronto_private.kitchen_orders(p_business,p_branch,p_after_time,p_after_id,false)
$$;

create function public.pronto_kitchen_today(
 p_business uuid,p_branch uuid,p_after_time timestamptz,p_after_id uuid
) returns jsonb language sql stable security definer set search_path='' as $$
 select pronto_private.kitchen_orders(p_business,p_branch,p_after_time,p_after_id,true)
$$;
revoke all on function public.pronto_kitchen_today(uuid,uuid,timestamptz,uuid) from public,anon,authenticated;
grant execute on function public.pronto_kitchen_today(uuid,uuid,timestamptz,uuid) to authenticated;

create function public.pronto_kitchen_cancel(p_business uuid,p_branch uuid,p_tab uuid,p_item uuid,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_actor uuid:=(select auth.uid());
 v_reason text:=btrim(p_reason);
 v_item pronto_private.restaurant_tab_items%rowtype;
begin
 if pronto_private.restaurant_role(p_business,p_branch) not in ('owner','manager') then
  raise exception 'restaurant_access_denied' using errcode='42501';
 end if;
 if v_reason is null or length(v_reason) not between 3 and 180 then
  raise exception 'restaurant_counter_reason_required' using errcode='22023';
 end if;
 -- Lock the same tab before its item, as in checkout and kitchen updates.
 perform 1 from pronto_private.restaurant_tabs
 where id=p_tab and business_id=p_business and branch_id=p_branch for update;
 if not found then
  raise exception 'restaurant_access_denied' using errcode='42501';
 end if;
 select * into v_item from pronto_private.restaurant_tab_items
 where id=p_item and tab_id=p_tab for update;
 if v_item.kitchen_status='cancelled' and v_item.cancelled_by=v_actor and v_item.cancel_reason=v_reason then
  return jsonb_build_object('id',p_item);
 end if;
 if coalesce(v_item.kitchen_status,'') not in ('queued','preparing') or not exists(
  select 1 from pronto_private.restaurant_tabs where id=p_tab and state='open') then
  raise exception 'restaurant_invalid_kitchen_status' using errcode='22023';
 end if;
 -- The checkout, totals and stock already exclude cancelled sale lines.
 update pronto_private.restaurant_tab_items set kitchen_status='cancelled',counter_status='cancelled',
  kitchen_updated_at=now(),kitchen_updated_by=v_actor,
  cancel_requested_at=now(),cancel_reason=v_reason,cancelled_by=v_actor where id=p_item;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(p_business,v_actor,'restaurant.kitchen_cancel',jsonb_build_object(
  'branch_id',p_branch,'tab_id',p_tab,'item_id',p_item,'reason',v_reason));
 return jsonb_build_object('id',p_item);
end $$;
revoke all on function public.pronto_kitchen_cancel(uuid,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.pronto_kitchen_cancel(uuid,uuid,uuid,uuid,text) to authenticated;

create or replace function public.pronto_restaurant_snapshot(p_business uuid,p_branch uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_role text:=pronto_private.restaurant_role(p_business,p_branch);
begin
 return jsonb_build_object(
  'products',case when v_role='comanda' then coalesce((select jsonb_agg(to_jsonb(p) order by p.name,p.id)
   from (select id,name,code,unit from public.pronto_products where business_id=p_business
    and branch_id=p_branch and active order by name,id limit 500) p),'[]'::jsonb) else '[]'::jsonb end,
  'tables',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,
   'occupied',exists(select 1 from pronto_private.restaurant_tabs t where t.table_id=m.id and t.state='open'))
   order by m.name,m.id) from pronto_private.restaurant_tables m
   where m.business_id=p_business and m.branch_id=p_branch),'[]'::jsonb),
  'tabs',coalesce((select jsonb_agg(jsonb_build_object(
   'id',t.id,'label',coalesce(m.name,t.customer_label),'customer_label',t.customer_label,
   'state',t.state,'opened_at',t.opened_at,'closed_at',t.closed_at,'bill_requested_at',t.bill_requested_at,
   'sale_id',case when v_role<>'comanda' then t.sale_id end,
   'total_cents',case when v_role='comanda' then null when t.state='paid' then a.total_cents when t.state='open' then items.total end,
   'items',items.list) order by t.opened_at,t.id)
   from (select * from pronto_private.restaurant_tabs z where z.business_id=p_business and z.branch_id=p_branch
    and z.state='open'
    union all
    select * from (select * from pronto_private.restaurant_tabs z where z.business_id=p_business and z.branch_id=p_branch
     and z.state in ('paid','cancelled') order by z.closed_at desc,z.id desc limit 20) recent) t
   left join pronto_private.restaurant_tables m on m.id=t.table_id
   left join public.pronto_sales a on a.business_id=t.business_id and a.id=t.sale_id
   cross join lateral (
    select coalesce((select sum(round(g.qty*p.price_cents))
     from (select product_id,sum(quantity) qty from pronto_private.restaurant_tab_items where tab_id=t.id and counter_status is distinct from 'cancelled' group by product_id) g
     join public.pronto_products p on p.id=g.product_id and p.business_id=p_business and p.branch_id=p_branch),0) as total,
     coalesce((select jsonb_agg(jsonb_build_object(
      'id',i.id,'product_name',i.product_name,'quantity',i.quantity,'unit',i.unit,
      'counter_status',i.counter_status,'delivered_at',i.delivered_at,'delivered_by',dp.display_name,
      'cancel_requested_at',i.cancel_requested_at,'cancelled_by',cp.display_name,'cancel_reason',i.cancel_reason,
      'cancel_reviewed_at',i.cancel_reviewed_at,'cancel_reviewed_by',rp.display_name,'cancel_resolution',i.cancel_resolution,
      'kitchen_status',i.kitchen_status,'kitchen_note',i.kitchen_note,'added_at',i.added_at,
      'kitchen_started_at',i.kitchen_started_at,
      'kitchen_ready_at',case when i.kitchen_status='ready' then i.kitchen_updated_at end,
      'kitchen_cancelled_at',case when i.kitchen_status='cancelled' then i.kitchen_updated_at end)
      order by i.added_at,i.id) from pronto_private.restaurant_tab_items i
      left join public.pronto_profiles dp on dp.user_id=i.delivered_by
      left join public.pronto_profiles cp on cp.user_id=i.cancelled_by
      left join public.pronto_profiles rp on rp.user_id=i.cancel_reviewed_by where i.tab_id=t.id),'[]'::jsonb) as list
   ) items),'[]'::jsonb));
end $$;
