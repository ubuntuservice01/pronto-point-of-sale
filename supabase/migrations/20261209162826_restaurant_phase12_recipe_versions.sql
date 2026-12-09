-- Phase 12.2 candidate, disposable CI only. Versioned technical sheets.
-- No changes to stock, price, sales, fiscal documents or accounting.
create table pronto_private.restaurant_recipe_versions (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 branch_id uuid not null,
 product_id uuid not null,
 revision integer not null check(revision>0),
 operation_id uuid not null,
 request_data jsonb not null,
 yield_portions numeric not null check(yield_portions>0),
 ingredients jsonb not null check(jsonb_typeof(ingredients)='array'),
 batch_cost_cents numeric,
 portion_cost_cents numeric,
 created_by uuid not null,
 created_at timestamptz not null default now(),
 foreign key(business_id,branch_id) references public.pronto_branches(business_id,id),
 foreign key(business_id,product_id) references public.pronto_products(business_id,id),
 unique(business_id,branch_id,product_id,revision),
 unique(business_id,branch_id,operation_id)
);
alter table pronto_private.restaurant_recipe_versions enable row level security;
revoke all on table pronto_private.restaurant_recipe_versions from public,anon,authenticated;

create function pronto_private.restaurant_recipe_unit_factor(p_from text,p_to text)
returns numeric language sql immutable set search_path to '' as $f$
 select case
  when p_from=p_to then 1::numeric
  when (p_from,p_to) in (('kg','g'),('l','ml')) then 1000::numeric
  when (p_from,p_to) in (('g','kg'),('ml','l')) then 0.001::numeric
  else null::numeric end
$f$;
revoke all on function pronto_private.restaurant_recipe_unit_factor(text,text) from public,anon,authenticated;

create function public.pronto_restaurant_recipe(p_action text,p_business uuid,p_branch uuid,p_product uuid,
 p_expected_revision integer default null,p_operation uuid default null,p_yield numeric default null,p_ingredients jsonb default null)
returns jsonb language plpgsql security definer set search_path to '' as $f$
declare actor uuid:=auth.uid(); role_name text; target public.pronto_products%rowtype;
 ingredient public.pronto_products%rowtype; saved pronto_private.restaurant_recipe_versions%rowtype;
 rev integer; line jsonb; normalized jsonb:='[]'::jsonb; req jsonb; ingredient_id uuid;
 qty numeric; factor numeric; stock_qty numeric; unit_cost numeric; line_cost numeric;
 total numeric:=0; complete_cost boolean:=true; seen uuid[]:='{}'::uuid[];
begin
 role_name:=pronto_private.member_role(p_business);
 if actor is null or role_name is null or role_name not in ('owner','manager') then
  raise exception 'restaurant_recipe_access_denied' using errcode='42501'; end if;
 perform pronto_private.require_branch(p_business,p_branch);
 if not exists(select 1 from public.pronto_businesses b join public.pronto_branches br on br.business_id=b.id
  where b.id=p_business and b.business_type='restaurant' and br.id=p_branch and br.active) then
  raise exception 'restaurant_recipe_access_denied' using errcode='42501'; end if;
 if p_product is null or p_action is null or p_action not in ('get','history','save') then
  raise exception 'restaurant_recipe_invalid' using errcode='22023'; end if;
 select * into target from public.pronto_products p where p.id=p_product and p.business_id=p_business and p.branch_id=p_branch;
 if not found then raise exception 'restaurant_recipe_access_denied' using errcode='42501'; end if;
 if p_action='get' then
  select * into saved from pronto_private.restaurant_recipe_versions r where r.business_id=p_business and r.branch_id=p_branch
   and r.product_id=p_product order by r.revision desc limit 1;
  return jsonb_build_object('recipe',case when saved.id is not null then to_jsonb(saved)-'request_data' else null end);
 elsif p_action='history' then
  return jsonb_build_object('versions',coalesce((select jsonb_agg(to_jsonb(v)-'request_data' order by v.revision desc)
   from (select * from pronto_private.restaurant_recipe_versions r where r.business_id=p_business and r.branch_id=p_branch
     and r.product_id=p_product order by r.revision desc limit 50) v),'[]'::jsonb));
 end if;
 if p_operation is null or p_expected_revision is null or p_expected_revision<0 or p_yield is null
  or p_yield::text in ('NaN','Infinity','-Infinity') or p_yield<=0 or p_yield>10000
  or p_yield<>round(p_yield,3) or jsonb_typeof(p_ingredients) is distinct from 'array'
  or pg_column_size(p_ingredients)>24000 then raise exception 'restaurant_recipe_invalid' using errcode='22023'; end if;
 if jsonb_array_length(p_ingredients) not between 1 and 100 then
  raise exception 'restaurant_recipe_invalid' using errcode='22023'; end if;
 req:=jsonb_build_object('product',p_product,'expected_revision',p_expected_revision,'yield',p_yield,'ingredients',p_ingredients);
 perform pg_advisory_xact_lock(hashtextextended('restaurant-recipes:'||p_branch::text,0));
 select * into saved from pronto_private.restaurant_recipe_versions r where r.business_id=p_business and r.branch_id=p_branch and r.operation_id=p_operation;
 if found then
  if saved.request_data is distinct from req or saved.created_by is distinct from actor then
   raise exception 'restaurant_recipe_conflict' using errcode='40001'; end if;
  return jsonb_build_object('recipe',to_jsonb(saved)-'request_data','duplicate',true);
 end if;
 select coalesce(max(r.revision),0) into rev from pronto_private.restaurant_recipe_versions r
  where r.business_id=p_business and r.branch_id=p_branch and r.product_id=p_product;
 if rev<>p_expected_revision then raise exception 'restaurant_recipe_conflict' using errcode='40001'; end if;
 -- Phase 12.2 supports flat recipes only; exclude nested dependencies in either direction.
 if exists(select 1 from (select distinct on (r.product_id) r.ingredients from pronto_private.restaurant_recipe_versions r
   where r.business_id=p_business and r.branch_id=p_branch order by r.product_id,r.revision desc) latest
   cross join lateral jsonb_array_elements(latest.ingredients) el
   where el->>'product_id'=p_product::text) then
  raise exception 'restaurant_recipe_nested_unsupported' using errcode='22023'; end if;
 perform 1 from public.pronto_products p where p.business_id=p_business and p.branch_id=p_branch
  and (p.id=p_product or p.id::text in(select lower(el->>'product_id') from jsonb_array_elements(p_ingredients) el))
  order by p.id for share;
 select * into target from public.pronto_products p where p.id=p_product and p.business_id=p_business and p.branch_id=p_branch and p.active;
 if not found then raise exception 'restaurant_recipe_product_unavailable' using errcode='22023'; end if;
 for line in select value from jsonb_array_elements(p_ingredients) loop
  if jsonb_typeof(line) is distinct from 'object' or (line-'product_id'-'quantity'-'unit')<>'{}'::jsonb
   or coalesce(line->>'product_id','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
   or coalesce(line->>'quantity','') !~ '^[0-9]{1,7}(\.[0-9]{1,3})?$'
   or coalesce(line->>'unit','')='' then raise exception 'restaurant_recipe_invalid_ingredient' using errcode='22023'; end if;
  ingredient_id:=(line->>'product_id')::uuid; qty:=(line->>'quantity')::numeric;
  if ingredient_id=p_product or ingredient_id=any(seen) or qty<=0 or qty>1000000 then
   raise exception 'restaurant_recipe_invalid_ingredient' using errcode='22023'; end if;
  select * into ingredient from public.pronto_products p where p.id=ingredient_id and p.business_id=p_business
   and p.branch_id=p_branch and p.active;
  if not found then raise exception 'restaurant_recipe_invalid_ingredient' using errcode='22023'; end if;
  if exists(select 1 from pronto_private.restaurant_recipe_versions r where r.business_id=p_business and r.branch_id=p_branch
   and r.product_id=ingredient_id) then raise exception 'restaurant_recipe_nested_unsupported' using errcode='22023'; end if;
  if jsonb_typeof(line->'unit') is distinct from 'string' then raise exception 'restaurant_recipe_invalid_unit' using errcode='22023'; end if;
  factor:=pronto_private.restaurant_recipe_unit_factor(line->>'unit',ingredient.unit);
  stock_qty:=qty*factor;
  if factor is null or stock_qty<=0 or stock_qty>1000000 or stock_qty<>round(stock_qty,3) or (not ingredient.allow_fractional and stock_qty<>trunc(stock_qty)) then
   raise exception 'restaurant_recipe_invalid_unit' using errcode='22023'; end if;
  -- Weighted cost of currently valid lots. Unknown/zero cost must never be silently treated as free.
  select case when count(*)>0 and bool_and(b.unit_cost_cents>0) then sum(b.qty*b.unit_cost_cents)/sum(b.qty) end
   into unit_cost from public.pronto_batches b where b.business_id=p_business and b.product_id=ingredient_id
    and b.qty>0 and (b.expires_on is null or b.expires_on>(now() at time zone 'Africa/Maputo')::date);
  line_cost:=stock_qty*unit_cost;
  if line_cost is null then complete_cost:=false; else total:=total+line_cost; end if;
  normalized:=normalized||jsonb_build_array(jsonb_build_object('product_id',ingredient_id,'name',ingredient.name,
   'quantity',qty,'unit',line->>'unit','stock_quantity',stock_qty,'stock_unit',ingredient.unit,
   'unit_cost_cents',unit_cost,'line_cost_cents',line_cost));
  seen:=array_append(seen,ingredient_id);
 end loop;
 insert into pronto_private.restaurant_recipe_versions(business_id,branch_id,product_id,revision,operation_id,request_data,
  yield_portions,ingredients,batch_cost_cents,portion_cost_cents,created_by)
 values(p_business,p_branch,p_product,rev+1,p_operation,req,p_yield,normalized,
  case when complete_cost then round(total,2) end,case when complete_cost then round(total/p_yield,2) end,actor)
 returning * into saved;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload) values(p_business,actor,'restaurant.recipe_saved',
  jsonb_build_object('branch_id',p_branch,'product_id',p_product,'recipe_id',saved.id,'revision',saved.revision,'cost_complete',complete_cost));
 return jsonb_build_object('recipe',to_jsonb(saved)-'request_data','duplicate',false);
end $f$;
revoke all on function public.pronto_restaurant_recipe(text,uuid,uuid,uuid,integer,uuid,numeric,jsonb) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_recipe(text,uuid,uuid,uuid,integer,uuid,numeric,jsonb) to authenticated;
