-- Phase 12.3 candidate: private atomic FEFO consumption. No live hook.
-- The sale engine must first be adapted to omit finished-product movements
-- for prepared items. This helper refuses a sale that already deducted them.
create table pronto_private.restaurant_ingredient_consumptions (
 sale_id uuid not null,
 business_id uuid not null,
 tab_item_id uuid not null,
 ingredient_id uuid not null,
 batch_id uuid not null,
 movement_id uuid not null unique references public.pronto_stock_movements(id),
 quantity numeric(16,3) not null check(quantity>0),
 unit_cost_cents bigint check(unit_cost_cents>=0),
 consumed_at timestamptz not null default now(),
 primary key(sale_id,tab_item_id,ingredient_id,batch_id),
 foreign key(business_id,sale_id) references public.pronto_sales(business_id,id),
 foreign key(tab_item_id,ingredient_id) references pronto_private.restaurant_ingredient_reservations(tab_item_id,ingredient_id),
 foreign key(business_id,batch_id) references public.pronto_batches(business_id,id),
 foreign key(business_id,ingredient_id) references public.pronto_products(business_id,id)
);
alter table pronto_private.restaurant_ingredient_consumptions enable row level security;
revoke all on table pronto_private.restaurant_ingredient_consumptions from public,anon,authenticated;

create function pronto_private.restaurant_consume_reserved_ingredients(p_tab uuid,p_sale uuid)
returns jsonb language plpgsql set search_path to '' as $fn$
declare t pronto_private.restaurant_tabs%rowtype; s public.pronto_sales%rowtype;
 actor uuid:=auth.uid(); demand record; reservation record; lot record;
 available numeric; remaining numeric; taken numeric; movement uuid; total_rows integer:=0; unknown_cost_rows integer:=0;
begin
 -- Lock order must match the adapted checkout: branch before tab before products.
 select * into t from pronto_private.restaurant_tabs where id=p_tab;
 if not found or actor is null then raise exception 'restaurant_ingredient_sale_invalid' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('restaurant-orders:'||t.branch_id::text,0));
 select * into t from pronto_private.restaurant_tabs where id=p_tab for update;
 select * into s from public.pronto_sales where id=p_sale and business_id=t.business_id and branch_id=t.branch_id;
 if not found or t.state<>'paid' or t.sale_id is distinct from p_sale or s.seller_id is distinct from actor or s.status<>'completed' then
  raise exception 'restaurant_ingredient_sale_invalid' using errcode='42501';
 end if;
 if not exists(select 1 from pronto_private.restaurant_ingredient_reservations r
 join pronto_private.restaurant_tab_items i on i.id=r.tab_item_id where i.tab_id=p_tab
 and r.business_id=t.business_id and r.branch_id=t.branch_id
 and i.counter_status is distinct from 'cancelled' and i.kitchen_status is distinct from 'cancelled') then
  return jsonb_build_object('allocations',0,'duplicate',false);
 end if;
 -- No prepared product can also have ordinary sale movements or unpinned
 -- lines in this candidate. Mixed same-product modes need explicit modelling.
 if exists(
  select 1 from pronto_private.restaurant_tab_items i
  where i.tab_id=p_tab and i.counter_status is distinct from 'cancelled' and i.kitchen_status is distinct from 'cancelled'
   and exists(select 1 from pronto_private.restaurant_ingredient_reservations r where r.tab_item_id=i.id)
   and (exists(select 1 from public.pronto_stock_movements m where m.business_id=t.business_id and m.reference_id=p_sale
    and m.product_id=i.product_id and m.kind='sale' and m.qty_delta<0)
    or exists(select 1 from pronto_private.restaurant_tab_items j where j.tab_id=p_tab and j.product_id=i.product_id
     and j.counter_status is distinct from 'cancelled' and j.kitchen_status is distinct from 'cancelled'
     and not exists(select 1 from pronto_private.restaurant_ingredient_reservations r2 where r2.tab_item_id=j.id))
    or (select coalesce(sum(si.qty),0) from public.pronto_sale_items si where si.business_id=t.business_id and si.sale_id=p_sale and si.product_id=i.product_id)
      <> (select coalesce(sum(j.quantity),0) from pronto_private.restaurant_tab_items j where j.tab_id=p_tab and j.product_id=i.product_id
       and j.counter_status is distinct from 'cancelled' and j.kitchen_status is distinct from 'cancelled'))
 ) then raise exception 'restaurant_ingredient_double_stock_guard' using errcode='22023'; end if;
 -- A completed replay must reconcile exactly with the immutable reservations.
 if exists(select 1 from pronto_private.restaurant_ingredient_consumptions c where c.sale_id=p_sale) then
  if exists(select 1 from pronto_private.restaurant_ingredient_reservations r
   join pronto_private.restaurant_tab_items i on i.id=r.tab_item_id
   where i.tab_id=p_tab and i.counter_status is distinct from 'cancelled' and i.kitchen_status is distinct from 'cancelled'
    and r.quantity<>(select coalesce(sum(c.quantity),0) from pronto_private.restaurant_ingredient_consumptions c
     where c.sale_id=p_sale and c.tab_item_id=r.tab_item_id and c.ingredient_id=r.ingredient_id)) then
   raise exception 'restaurant_ingredient_consumption_conflict' using errcode='40001'; end if;
  return jsonb_build_object('allocations',(select count(*) from pronto_private.restaurant_ingredient_consumptions c where c.sale_id=p_sale),'duplicate',true);
 end if;
 perform 1 from public.pronto_products p
 where p.business_id=t.business_id and p.branch_id=t.branch_id
 and exists(select 1 from pronto_private.restaurant_ingredient_reservations r join pronto_private.restaurant_tab_items i on i.id=r.tab_item_id
  where i.tab_id=p_tab and r.ingredient_id=p.id and i.counter_status is distinct from 'cancelled' and i.kitchen_status is distinct from 'cancelled')
 order by p.id for update;
 for demand in select r.ingredient_id,sum(r.quantity) qty,min(r.stock_unit) unit
  from pronto_private.restaurant_ingredient_reservations r join pronto_private.restaurant_tab_items i on i.id=r.tab_item_id
  where i.tab_id=p_tab and r.business_id=t.business_id and r.branch_id=t.branch_id
   and i.counter_status is distinct from 'cancelled' and i.kitchen_status is distinct from 'cancelled'
  group by r.ingredient_id order by r.ingredient_id
 loop
  select pronto_private.restaurant_order_stock(p.business_id,p.id,p.stock) into available from public.pronto_products p
   where p.id=demand.ingredient_id and p.business_id=t.business_id and p.branch_id=t.branch_id and p.active and p.unit=demand.unit;
  if available is null or available<demand.qty+pronto_private.restaurant_ingredient_reserved(t.business_id,t.branch_id,demand.ingredient_id) then
   raise exception 'restaurant_ingredient_unavailable' using errcode='22023'; end if;
 end loop;
 for reservation in select r.* from pronto_private.restaurant_ingredient_reservations r
  join pronto_private.restaurant_tab_items i on i.id=r.tab_item_id where i.tab_id=p_tab
  and r.business_id=t.business_id and r.branch_id=t.branch_id
  and i.counter_status is distinct from 'cancelled' and i.kitchen_status is distinct from 'cancelled'
  order by r.ingredient_id,r.tab_item_id
 loop
  remaining:=reservation.quantity;
  for lot in select b.id,b.qty,b.unit_cost_cents from public.pronto_batches b
   where b.business_id=t.business_id and b.product_id=reservation.ingredient_id and b.qty>0
    and (b.expires_on is null or b.expires_on>(now() at time zone 'Africa/Maputo')::date)
    and not exists(select 1 from public.pronto_pharmacy_lot_holds h where h.business_id=b.business_id and h.batch_id=b.id and h.active)
   order by b.expires_on asc nulls last,b.received_at,b.id for update
  loop
   exit when remaining<=0;
   taken:=least(remaining,lot.qty);
   update public.pronto_batches set qty=qty-taken where id=lot.id and qty>=taken;
   if not found then raise exception 'restaurant_ingredient_unavailable' using errcode='22023'; end if;
   insert into public.pronto_stock_movements(business_id,product_id,batch_id,actor_id,kind,qty_delta,reference_id,reason)
    values(t.business_id,reservation.ingredient_id,lot.id,actor,'sale',-taken,p_sale,'Consumo de ficha técnica')
    returning id into movement;
   insert into pronto_private.restaurant_ingredient_consumptions(sale_id,business_id,tab_item_id,ingredient_id,batch_id,movement_id,quantity,unit_cost_cents)
    values(p_sale,t.business_id,reservation.tab_item_id,reservation.ingredient_id,lot.id,movement,taken,lot.unit_cost_cents);
   total_rows:=total_rows+1;
   if lot.unit_cost_cents is null then unknown_cost_rows:=unknown_cost_rows+1; end if;
   remaining:=remaining-taken;
  end loop;
  if remaining>0 then raise exception 'restaurant_ingredient_unavailable' using errcode='22023'; end if;
  update public.pronto_products set stock=stock-reservation.quantity,revision=revision+1
   where id=reservation.ingredient_id and business_id=t.business_id and branch_id=t.branch_id and stock>=reservation.quantity;
  if not found then raise exception 'restaurant_ingredient_unavailable' using errcode='22023'; end if;
 end loop;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
  values(t.business_id,actor,'restaurant.ingredients_consumed',jsonb_build_object('tab_id',p_tab,'sale_id',p_sale,'allocations',total_rows,'unknown_cost_allocations',unknown_cost_rows));
 return jsonb_build_object('allocations',total_rows,'duplicate',false);
end $fn$;
revoke all on function pronto_private.restaurant_consume_reserved_ingredients(uuid,uuid) from public,anon,authenticated;
