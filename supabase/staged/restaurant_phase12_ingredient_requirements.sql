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
