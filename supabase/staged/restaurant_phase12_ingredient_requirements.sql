-- Phase 12.3 candidate: internal calculation only; no triggers or changes to live stock.
-- A persisted, explicitly selected recipe version is required. Never resolve the
-- latest version at checkout: open orders must retain the version approved.
create function pronto_private.restaurant_recipe_requirements(
 p_business uuid,p_branch uuid,p_product uuid,p_recipe uuid,p_quantity numeric
)
returns table(ingredient_id uuid,stock_quantity numeric,stock_unit text)
language plpgsql stable set search_path to '' as $fn$
declare r pronto_private.restaurant_recipe_versions%rowtype;
 v_line jsonb; v_product public.pronto_products%rowtype; v_qty numeric;
begin
 if p_business is null or p_branch is null or p_product is null or p_recipe is null
 or p_quantity is null or p_quantity::text in ('NaN','Infinity','-Infinity')
 or p_quantity<=0 or p_quantity>1000000 or p_quantity<>round(p_quantity,3) then
  raise exception 'restaurant_recipe_quantity_invalid' using errcode='22023';
 end if;
 select * into r from pronto_private.restaurant_recipe_versions rv
 where rv.id=p_recipe and rv.business_id=p_business and rv.branch_id=p_branch and rv.product_id=p_product;
 if not found then raise exception 'restaurant_recipe_version_invalid' using errcode='22023'; end if;
 if not exists(select 1 from public.pronto_products p where p.id=p_product and p.business_id=p_business and p.branch_id=p_branch and p.active) then
  raise exception 'restaurant_recipe_product_unavailable' using errcode='22023';
 end if;
 for v_line in select value from jsonb_array_elements(r.ingredients) order by value->>'product_id'
 loop
  select * into v_product from public.pronto_products p
   where p.id=(v_line->>'product_id')::uuid and p.business_id=p_business and p.branch_id=p_branch and p.active;
  if not found or v_product.unit is distinct from v_line->>'stock_unit' then
   raise exception 'restaurant_recipe_ingredient_changed' using errcode='22023';
  end if;
  v_qty:=(v_line->>'stock_quantity')::numeric*p_quantity;
  -- Require exact representability in the stock ledger; do not silently round.
  if v_qty<=0 or v_qty>1000000*r.yield_portions
   or mod(v_qty*1000,r.yield_portions)<>0 then
   raise exception 'restaurant_recipe_consumption_precision' using errcode='22023';
  end if;
  v_qty:=round(v_qty/r.yield_portions,3);
  if v_qty<=0 or (not v_product.allow_fractional and v_qty<>trunc(v_qty)) then
   raise exception 'restaurant_recipe_consumption_precision' using errcode='22023';
  end if;
  ingredient_id:=v_product.id;stock_quantity:=v_qty;stock_unit:=v_product.unit;return next;
 end loop;
end $fn$;
revoke all on function pronto_private.restaurant_recipe_requirements(uuid,uuid,uuid,uuid,numeric) from public,anon,authenticated;

-- Private, immutable snapshot per tab line. No live hooks until the sale,
-- cancellation and direct POS paths are integrated and tested together.
create table pronto_private.restaurant_ingredient_reservations (
 tab_item_id uuid not null references pronto_private.restaurant_tab_items(id),
 recipe_id uuid not null references pronto_private.restaurant_recipe_versions(id),
 business_id uuid not null,
 branch_id uuid not null,
 ingredient_id uuid not null,
 quantity numeric(16,3) not null check(quantity>0),
 stock_unit text not null,
 reserved_at timestamptz not null default now(),
 primary key(tab_item_id,ingredient_id),
 foreign key(business_id,branch_id) references public.pronto_branches(business_id,id),
 foreign key(business_id,ingredient_id) references public.pronto_products(business_id,id)
);
alter table pronto_private.restaurant_ingredient_reservations enable row level security;
revoke all on table pronto_private.restaurant_ingredient_reservations from public,anon,authenticated;
create index restaurant_ingredient_reservation_scope_idx on pronto_private.restaurant_ingredient_reservations(business_id,branch_id,ingredient_id);

-- Count active snapshots and ordinary article reservations. Cancelled lines
-- and closed tabs no longer reserve stock. No actual stock movement here.
create function pronto_private.restaurant_ingredient_reserved(p_business uuid,p_branch uuid,p_ingredient uuid,p_exclude_item uuid default null)
returns numeric language sql stable set search_path to '' as $fn$
 select coalesce((
  select sum(r.quantity)
  from pronto_private.restaurant_ingredient_reservations r
  join pronto_private.restaurant_tab_items i on i.id=r.tab_item_id
  join pronto_private.restaurant_tabs t on t.id=i.tab_id
  where r.business_id=p_business and r.branch_id=p_branch and r.ingredient_id=p_ingredient
   and t.business_id=p_business and t.branch_id=p_branch and t.state='open'
   and i.counter_status is distinct from 'cancelled' and i.kitchen_status is distinct from 'cancelled'
   and i.id is distinct from p_exclude_item
 ),0)+coalesce((
  select sum(i.quantity) from pronto_private.restaurant_tab_items i
  join pronto_private.restaurant_tabs t on t.id=i.tab_id
  where t.business_id=p_business and t.branch_id=p_branch and t.state='open'
   and i.product_id=p_ingredient and i.counter_status is distinct from 'cancelled'
   and i.kitchen_status is distinct from 'cancelled' and i.id is distinct from p_exclude_item
   and not exists(select 1 from pronto_private.restaurant_ingredient_reservations r where r.tab_item_id=i.id)
 ),0)
$fn$;
revoke all on function pronto_private.restaurant_ingredient_reserved(uuid,uuid,uuid,uuid) from public,anon,authenticated;

-- Internal caller must already have authorized the tab mutation. Acquire the
-- same branch lock as order approval BEFORE any tab/product locks. Only a
-- disposable test may call this candidate until the complete integration.
create function pronto_private.restaurant_reserve_ingredients(p_business uuid,p_branch uuid,p_item uuid,p_recipe uuid)
returns void language plpgsql set search_path to '' as $fn$
declare i pronto_private.restaurant_tab_items%rowtype;
 t pronto_private.restaurant_tabs%rowtype; req record;
 available numeric; existing_count integer; expected_count integer;
begin
 perform pg_advisory_xact_lock(hashtextextended('restaurant-orders:'||p_branch::text,0));
 select x.* into t from pronto_private.restaurant_tabs x
 join pronto_private.restaurant_tab_items y on y.tab_id=x.id
 where y.id=p_item and x.business_id=p_business and x.branch_id=p_branch and x.state='open' for update of x;
 if not found then raise exception 'restaurant_recipe_tab_invalid' using errcode='22023'; end if;
 select * into i from pronto_private.restaurant_tab_items x where x.id=p_item and x.tab_id=t.id for update;
 if not found or i.counter_status is not distinct from 'cancelled' or i.kitchen_status is not distinct from 'cancelled' then
  raise exception 'restaurant_recipe_tab_invalid' using errcode='22023';
 end if;
 -- A replay must match the exact immutable version and original quantities.
 select count(*) into existing_count from pronto_private.restaurant_ingredient_reservations r where r.tab_item_id=p_item;
 if existing_count>0 then
  select count(*) into expected_count from pronto_private.restaurant_recipe_requirements(p_business,p_branch,i.product_id,p_recipe,i.quantity);
  if existing_count<>expected_count or exists(
   select 1 from pronto_private.restaurant_ingredient_reservations r
   left join pronto_private.restaurant_recipe_requirements(p_business,p_branch,i.product_id,p_recipe,i.quantity) q
    on q.ingredient_id=r.ingredient_id
   where r.tab_item_id=p_item and (r.recipe_id<>p_recipe or r.business_id<>p_business or r.branch_id<>p_branch
    or q.stock_quantity is distinct from r.quantity or q.stock_unit is distinct from r.stock_unit)
  ) then raise exception 'restaurant_recipe_reservation_conflict' using errcode='40001'; end if;
  return;
 end if;
 -- Lock ingredient rows in deterministic order. Direct stock mutations use
 -- these product rows too; the final integration must enforce reserved sums.
 perform 1 from public.pronto_products p
 join pronto_private.restaurant_recipe_requirements(p_business,p_branch,i.product_id,p_recipe,i.quantity) q on q.ingredient_id=p.id
 where p.business_id=p_business and p.branch_id=p_branch order by p.id for update of p;
 for req in select * from pronto_private.restaurant_recipe_requirements(p_business,p_branch,i.product_id,p_recipe,i.quantity)
 loop
  select pronto_private.restaurant_order_stock(p.business_id,p.id,p.stock) into available
   from public.pronto_products p where p.id=req.ingredient_id and p.business_id=p_business and p.branch_id=p_branch;
  if available is null or available<req.stock_quantity+pronto_private.restaurant_ingredient_reserved(p_business,p_branch,req.ingredient_id,p_item) then
   raise exception 'restaurant_ingredient_unavailable' using errcode='22023';
  end if;
  insert into pronto_private.restaurant_ingredient_reservations(tab_item_id,recipe_id,business_id,branch_id,ingredient_id,quantity,stock_unit)
   values(p_item,p_recipe,p_business,p_branch,req.ingredient_id,req.stock_quantity,req.stock_unit);
 end loop;
end $fn$;
revoke all on function pronto_private.restaurant_reserve_ingredients(uuid,uuid,uuid,uuid) from public,anon,authenticated;

-- Explicit opt-in per prepared product. No rows are seeded; creating a recipe
-- alone never changes the existing stock mode. Activation must be implemented
-- with branch locking and open-order checks before this candidate is released.
create table pronto_private.restaurant_prepared_products (
 business_id uuid not null,branch_id uuid not null,product_id uuid not null,
 enabled_at timestamptz not null default now(),
 primary key(business_id,branch_id,product_id),
 foreign key(business_id,branch_id) references public.pronto_branches(business_id,id),
 foreign key(business_id,product_id) references public.pronto_products(business_id,id)
);
alter table pronto_private.restaurant_prepared_products enable row level security;
revoke all on table pronto_private.restaurant_prepared_products from public,anon,authenticated;
create function pronto_private.restaurant_active_recipe(p_business uuid,p_branch uuid,p_product uuid)
returns uuid language plpgsql stable set search_path to '' as $fn$
declare r uuid;
begin
 if not exists(select 1 from pronto_private.restaurant_prepared_products x
 where x.business_id=p_business and x.branch_id=p_branch and x.product_id=p_product) then return null; end if;
 select v.id into r from pronto_private.restaurant_recipe_versions v
 where v.business_id=p_business and v.branch_id=p_branch and v.product_id=p_product
 order by v.revision desc limit 1;
 if r is null then raise exception 'restaurant_recipe_version_invalid' using errcode='22023'; end if;
 return r;
end $fn$;
revoke all on function pronto_private.restaurant_active_recipe(uuid,uuid,uuid) from public,anon,authenticated;
