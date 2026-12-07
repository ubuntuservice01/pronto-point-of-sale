-- Phase 06: one financial engine, with database-owned digital price snapshots.
-- No prices, quantities or fiscal settings are accepted from guest/staff payloads.
-- The original two-argument merchant_action keeps its ACL and ordinary behaviour.
-- Only revoked private helpers can call the third-argument core.

create function pronto_private.restaurant_guest_order_fiscal_fingerprint(p_business uuid,p_product uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
  'product',jsonb_build_object('treatment',p.fiscal_treatment,'rate_bps',p.fiscal_rate_bps,'exemption_reason',p.fiscal_exemption_reason),
  'category_rule',(select jsonb_build_object('treatment',r.treatment,'rate_bps',r.rate_bps,'exemption_reason',r.exemption_reason)
   from public.pronto_fiscal_category_rules r where r.business_id=p_business and r.category=p.category),
  'settings',(select jsonb_build_object('tax_regime',s.tax_regime,'prices_include_vat',s.prices_include_vat,
   'effective_from',s.effective_from,'default_rate_bps',s.default_rate_bps)
   from public.pronto_fiscal_settings s where s.business_id=p_business))
 from public.pronto_products p where p.id=p_product and p.business_id=p_business
$$;
revoke all on function pronto_private.restaurant_guest_order_fiscal_fingerprint(uuid,uuid) from public,anon,authenticated;

-- Conventional lines retain the POS's product aggregation/rounding. Digital
-- variants retain per-line rounding, real physical quantity and accepted extras.
create function pronto_private.restaurant_tab_charge_lines(p_tab uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 with legacy as (
  select i.product_id,sum(i.quantity) quantity,p.price_cents unit_price_cents,p.name snapshot_name
  from pronto_private.restaurant_tab_items i join pronto_private.restaurant_tabs t on t.id=i.tab_id
  join public.pronto_products p on p.id=i.product_id and p.business_id=t.business_id and p.branch_id=t.branch_id
  where i.tab_id=p_tab and i.guest_order_id is null and i.counter_status is distinct from 'cancelled'
   and i.kitchen_status is distinct from 'cancelled'
  group by i.product_id,p.price_cents,p.name
 ), lines as (
  select product_id,quantity,unit_price_cents,round(quantity*unit_price_cents)::bigint line_total_cents,snapshot_name,
   '0:'||product_id::text sort_key from legacy
  union all
  select i.product_id,i.quantity,(o.items->i.guest_line_index->>'unit_total_cents')::bigint,
   (o.items->i.guest_line_index->>'line_total_cents')::bigint,
   (o.items->i.guest_line_index->>'name')||coalesce((select ' · '||string_agg(
    (ex->>'quantity')||' × '||(ex->>'name'),', ' order by n)
    from jsonb_array_elements(o.items->i.guest_line_index->'extras') with ordinality x(ex,n)),''),
   '1:'||i.id::text
  from pronto_private.restaurant_tab_items i
  join pronto_private.restaurant_guest_orders o on o.id=i.guest_order_id and o.tab_id=i.tab_id
  where i.tab_id=p_tab and i.counter_status is distinct from 'cancelled' and i.kitchen_status is distinct from 'cancelled'
 )
 select coalesce(jsonb_agg(jsonb_build_object('product_id',product_id,'quantity',quantity,
  'unit_price_cents',unit_price_cents,'line_total_cents',line_total_cents,'snapshot_name',snapshot_name) order by sort_key),'[]'::jsonb)
 from lines
$$;
revoke all on function pronto_private.restaurant_tab_charge_lines(uuid) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION pronto_private.merchant_action_core(p_action text, p_data jsonb, p_restaurant_lines jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
 SET "TimeZone" TO 'Africa/Maputo'
AS $function$
declare
 v_business uuid;
 v_branch uuid;
 v_actor uuid:=(select auth.uid());
 v_role text;
 v_result jsonb;
 v_product uuid;
 v_cash uuid;
 v_sale uuid;
 v_key uuid;
 v_hash text;
 v_hash_saved text;
 v_label text;
 v_code text;
 v_seq bigint;
 v_name text;
 v_category text;
 v_unit text;
 v_price bigint;
 v_min numeric(16,3);
 v_qty numeric(16,3);
 v_stock numeric(16,3);
 v_expiry date;
 v_lot text;
 v_batch_id uuid;
 v_avail numeric(16,3);
 v_take numeric(16,3);
 v_remaining numeric(16,3);
 v_current numeric(16,3);
 v_cost bigint;
 v_amount bigint;
 v_discount bigint;
 v_subtotal bigint:=0;
 v_total bigint;
 v_paid bigint:=0;
 v_cash_due bigint:=0;
 v_received bigint;
 v_expected bigint;
 v_counted bigint;
 v_difference bigint;
 v_kind text;
 v_method text;
 v_reference text;
 v_items jsonb;
 v_allocations jsonb;
 v_row record;
 v_batch record;
 v_line record;
 v_payment record;
 v_seen_products uuid[]:='{}'::uuid[];
 v_seen_methods text[]:='{}'::text[];
 v_method_count int:=0;
 v_found boolean;
 v_prev uuid;
begin
 -- The third argument is supplied only by revoked private restaurant checkout.
 -- Public sale callers keep the original product-price path through the wrapper.
 if p_restaurant_lines is not null and (p_action<>'sale_complete'
  or jsonb_typeof(p_restaurant_lines) is distinct from 'array') then
  raise exception 'invalid_sale' using errcode='22023'; end if;
 perform pronto_private.require_branch((nullif(p_data->>'business_id',''))::uuid,(nullif(p_data->>'branch_id',''))::uuid);
 if v_actor is null or p_action is null or p_data is null
    or pg_catalog.jsonb_typeof(p_data)<>'object'
    or pg_catalog.pg_column_size(p_data)>32768 then
  raise exception 'invalid_request' using errcode='22023';
 end if;
 v_business:=(p_data->>'business_id')::uuid;
 v_branch:=(p_data->>'branch_id')::uuid;
 if v_business is null or v_branch is null then raise exception 'missing_scope' using errcode='22023'; end if;
 v_role:=pronto_private.member_role(v_business);
 if v_role is null then raise exception 'shop_access_required' using errcode='42501'; end if;
 perform 1 from public.pronto_branches
  where business_id=v_business and id=v_branch and active;
 if not found then raise exception 'branch_unavailable' using errcode='22023'; end if;

 if p_action='product_create' then
  if v_role not in ('owner','manager','stock') then raise exception 'stock_permission' using errcode='42501'; end if;
  v_name:=pg_catalog.btrim(p_data->>'name');
  v_category:=coalesce(pg_catalog.btrim(p_data->>'category'),'');
  v_unit:=p_data->>'unit';
  v_price:=(p_data->>'price_cents')::bigint;
  v_min:=coalesce((p_data->>'min_stock')::numeric,0);
  v_code:=nullif(pg_catalog.btrim(p_data->>'code'),'');
  if v_name is null or length(v_name) not between 1 and 200
   or length(v_category)>100 or v_unit not in
    ('un','m','m²','kg','g','l','ml','caixa','pacote','saco','rolo','par','conjunto')
   or v_price is null or v_price<=0 or v_price>999999999999
   or v_min<0 or v_min>100000000 or v_min<>round(v_min,3)
   or (v_unit in ('un','caixa','pacote','saco','rolo','par','conjunto') and v_min<>trunc(v_min))
   or length(coalesce(v_code,''))>80 then
   raise exception 'invalid_product' using errcode='22023';
  end if;
  if v_code is null then
   insert into public.pronto_product_code_counters(branch_id,last_number)
     values(v_branch,0) on conflict(branch_id) do nothing;
   loop
    update public.pronto_product_code_counters set last_number=last_number+1
      where branch_id=v_branch returning last_number into v_seq;
    if v_seq>999999999999 then raise exception 'product_code_limit' using errcode='22023'; end if;
    v_code:='PR-'||pg_catalog.lpad(v_seq::text,6,'0');
    exit when not exists(select 1 from public.pronto_products
     where branch_id=v_branch and lower(code)=lower(v_code));
   end loop;
  end if;
  insert into public.pronto_products(business_id,branch_id,name,category,code,unit,price_cents,min_stock,stock)
   values(v_business,v_branch,v_name,v_category,v_code,v_unit,v_price,v_min,0)
   returning id into v_product;
  v_result:=pg_catalog.jsonb_build_object('product_id',v_product,'code',v_code);

 elsif p_action='stock_receive' then
  if v_role not in ('owner','manager','stock') then raise exception 'stock_permission' using errcode='42501'; end if;
  v_product:=(p_data->>'product_id')::uuid;
  v_qty:=(p_data->>'quantity')::numeric;
  v_expiry:=nullif(p_data->>'expires_on','')::date;
  v_lot:=nullif(pg_catalog.btrim(p_data->>'lot_number'),'');
  v_cost:=nullif(p_data->>'unit_cost_cents','')::bigint;
  if v_qty is null or v_qty<=0 or v_qty>1000000 or v_qty<>round(v_qty,3)
    or length(coalesce(v_lot,''))>100 or (v_cost is not null and (v_cost<0 or v_cost>999999999999))
    or (v_expiry is not null and v_expiry<=current_date) then
   raise exception 'invalid_receipt' using errcode='22023';
  end if;
  select p.unit into v_unit from public.pronto_products p
   where p.id=v_product and p.business_id=v_business and p.branch_id=v_branch and p.active for update;
  if not found then raise exception 'product_unavailable' using errcode='22023'; end if;
  if v_unit in ('un','caixa','pacote','saco','rolo','par','conjunto') and v_qty<>trunc(v_qty) then
   raise exception 'integer_quantity_required' using errcode='22023'; end if;
  insert into public.pronto_batches(business_id,product_id,lot_number,expires_on,qty,unit_cost_cents)
   values(v_business,v_product,v_lot,v_expiry,v_qty,v_cost) returning id into v_batch_id;
  update public.pronto_products set stock=stock+v_qty,revision=revision+1 where id=v_product;
  insert into public.pronto_stock_movements(business_id,product_id,batch_id,actor_id,kind,qty_delta,reference_id)
   values(v_business,v_product,v_batch_id,v_actor,'receive',v_qty,v_batch_id);
  v_result:=pg_catalog.jsonb_build_object('product_id',v_product,'batch_id',v_batch_id,'quantity',v_qty);

 elsif p_action='cash_open' then
  return pronto_private.cash_control('open',p_data);
 elsif p_action='cash_close' then
  return pronto_private.cash_control('close',p_data);
 elsif p_action='sale_complete' then
  if v_role not in ('owner','manager','cashier') then raise exception 'sale_permission' using errcode='42501'; end if;
  v_cash:=(p_data->>'session_id')::uuid;
  v_key:=(p_data->>'idempotency_key')::uuid;
  v_items:=coalesce(p_restaurant_lines,p_data->'items');
  v_allocations:=p_data->'allocations';
  v_discount:=coalesce((p_data->>'discount_cents')::bigint,0);
  v_received:=coalesce((p_data->>'cash_received_cents')::bigint,0);
  if v_key is null
   or pg_catalog.jsonb_typeof(v_items)<>'array'
   or pg_catalog.jsonb_array_length(v_items) not between 1 and 100
   or pg_catalog.jsonb_typeof(v_allocations)<>'array'
   or pg_catalog.jsonb_array_length(v_allocations) not between 1 and 4
   or v_discount<0 or v_received<0 or v_received>999999999999 then
   raise exception 'invalid_sale' using errcode='22023'; end if;
  v_hash:=pg_catalog.md5(p_data::text||case when p_restaurant_lines is null then '' else ':'||p_restaurant_lines::text end);
  -- Idempotency works even when two browser tabs submit the same request at once.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_business::text||':'||v_key::text,0));
  select s.id,s.request_hash into v_prev,v_hash_saved from public.pronto_sales s
   where s.business_id=v_business and s.idempotency_key=v_key;
  if found then
   if v_hash_saved<>v_hash then raise exception 'idempotency_conflict' using errcode='22023'; end if;
   return pg_catalog.jsonb_build_object('sale_id',v_prev,'duplicate',true);
  end if;
  if v_cash is not null then
   select s.id into v_cash from public.pronto_cash_sessions s
    where s.id=v_cash and s.business_id=v_business and s.branch_id=v_branch
      and s.operator_id=v_actor and s.status='open'
      and s.blocked_at is null and s.close_requested_at is null for update;
   if not found then raise exception 'cash_session_unavailable' using errcode='22023'; end if;
  elsif coalesce((select opening_required from public.pronto_cash_policies
    where business_id=v_business and branch_id=v_branch),true) then
   raise exception 'cash_open_required' using errcode='42501';
  end if;
  -- Acquire product row locks in deterministic order to protect against overselling.
  for v_row in select distinct (el->>'product_id')::uuid id
   from pg_catalog.jsonb_array_elements(v_items) el order by id
  loop
   perform 1 from public.pronto_products p where p.id=v_row.id
    and p.business_id=v_business and p.branch_id=v_branch and p.active for update;
   if not found then raise exception 'product_unavailable' using errcode='22023'; end if;
  end loop;
  for v_line in select el as item from pg_catalog.jsonb_array_elements(v_items) el
  loop
   v_product:=(v_line.item->>'product_id')::uuid;
   v_qty:=(v_line.item->>'quantity')::numeric;
   if (p_restaurant_lines is null and v_product=any(v_seen_products)) or v_qty is null or v_qty<=0 or v_qty>1000000
    or v_qty<>round(v_qty,3) then raise exception 'invalid_sale_item' using errcode='22023'; end if;
   v_seen_products:=pg_catalog.array_append(v_seen_products,v_product);
   select p.price_cents,p.stock,p.unit into v_price,v_stock,v_unit
    from public.pronto_products p
    where p.id=v_product and p.business_id=v_business and p.branch_id=v_branch and p.active;
   if not found or v_stock<(case when p_restaurant_lines is null then v_qty else
    (select sum((el->>'quantity')::numeric) from jsonb_array_elements(v_items) el
     where (el->>'product_id')::uuid=v_product) end) then
    raise exception 'insufficient_stock' using errcode='22023'; end if;
   if p_restaurant_lines is not null then
    v_price:=(v_line.item->>'unit_price_cents')::bigint;
    if v_price is null or v_price<0 or v_price>999999999999
     or (v_line.item->>'line_total_cents')::bigint is distinct from round(v_price*v_qty)::bigint
     or coalesce(length(v_line.item->>'snapshot_name'),0) not between 1 and 4000 then
     raise exception 'invalid_sale_item' using errcode='22023'; end if;
   end if;
   if v_unit in ('un','caixa','pacote','saco','rolo','par','conjunto')
    and v_qty<>trunc(v_qty) then raise exception 'integer_quantity_required' using errcode='22023'; end if;
   v_subtotal:=v_subtotal+round(v_price*v_qty)::bigint;
  end loop;
  if v_discount>=v_subtotal then raise exception 'discount_exceeds_sale' using errcode='22023'; end if;
  v_total:=v_subtotal-v_discount;
  for v_payment in select el as item from pg_catalog.jsonb_array_elements(v_allocations) el
  loop
   v_method:=v_payment.item->>'method';
   v_amount:=(v_payment.item->>'amount_cents')::bigint;
   if v_method not in ('cash','mpesa','emola','transfer') or v_method is null
    or v_method=any(v_seen_methods) or v_amount is null or v_amount<=0 then
    raise exception 'invalid_payment' using errcode='22023'; end if;
   v_seen_methods:=pg_catalog.array_append(v_seen_methods,v_method);
   v_method_count:=v_method_count+1;
   v_paid:=v_paid+v_amount;
   if v_method='cash' then v_cash_due:=v_amount; end if;
  end loop;
  if v_paid<>v_total or v_cash_due>v_received then
   raise exception 'payment_mismatch' using errcode='22023'; end if;

  v_sale:=pg_catalog.gen_random_uuid();
  insert into public.pronto_sales(id,business_id,branch_id,seller_id,session_id,
   subtotal_cents,discount_cents,total_cents,method,idempotency_key,request_hash)
   values(v_sale,v_business,v_branch,v_actor,v_cash,v_subtotal,v_discount,v_total,
    case when v_method_count>1 then 'mixed' else v_seen_methods[1] end,v_key,v_hash);

  -- FEFO allocations and stock ledger are atomic with the sale.
  for v_line in select el as item from pg_catalog.jsonb_array_elements(v_items) el
  loop
   v_product:=(v_line.item->>'product_id')::uuid;
   v_qty:=(v_line.item->>'quantity')::numeric;
   select p.price_cents,p.name into v_price,v_name
    from public.pronto_products p where p.id=v_product;
   if p_restaurant_lines is not null then
    v_price:=(v_line.item->>'unit_price_cents')::bigint;
    v_name:=v_line.item->>'snapshot_name';
   end if;
   insert into public.pronto_sale_items(business_id,sale_id,product_id,qty,
    unit_price_cents,line_total_cents,snapshot_name)
    values(v_business,v_sale,v_product,v_qty,v_price,round(v_price*v_qty)::bigint,v_name);
   v_remaining:=v_qty;
   for v_batch in select b.id,b.qty from public.pronto_batches b
    where b.business_id=v_business and b.product_id=v_product
      and b.qty>0 and (b.expires_on is null or b.expires_on>current_date)
      and not exists (select 1 from public.pronto_pharmacy_lot_holds h
       where h.business_id=b.business_id and h.batch_id=b.id and h.active)
    order by b.expires_on asc nulls last,b.received_at,b.id for update
   loop
    exit when v_remaining<=0;
    v_take:=least(v_remaining,v_batch.qty);
    update public.pronto_batches set qty=qty-v_take where id=v_batch.id;
    insert into public.pronto_stock_movements(business_id,product_id,batch_id,actor_id,kind,qty_delta,reference_id)
     values(v_business,v_product,v_batch.id,v_actor,'sale',-v_take,v_sale);
    v_remaining:=v_remaining-v_take;
   end loop;
   if v_remaining>0 then raise exception 'insufficient_unexpired_lots' using errcode='22023'; end if;
   update public.pronto_products set stock=stock-v_qty,revision=revision+1
    where id=v_product and stock>=v_qty;
   if not found then raise exception 'insufficient_stock' using errcode='22023'; end if;
  end loop;
  for v_payment in select el as item from pg_catalog.jsonb_array_elements(v_allocations) el
  loop
   v_method:=v_payment.item->>'method';
   v_amount:=(v_payment.item->>'amount_cents')::bigint;
   v_reference:=nullif(pg_catalog.btrim(v_payment.item->>'reference'),'');
   if length(coalesce(v_reference,''))>128 then raise exception 'invalid_reference' using errcode='22023'; end if;
   insert into public.pronto_payment_allocations(business_id,sale_id,method,amount_cents,reference,confirmed_by)
    values(v_business,v_sale,v_method,v_amount,v_reference,v_actor);
  end loop;
  v_result:=pg_catalog.jsonb_build_object('sale_id',v_sale,'duplicate',false,
    'total_cents',v_total,'change_cents',v_received-v_cash_due);

 else
  raise exception 'unknown_shop_action' using errcode='22023';
 end if;

 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
  values(v_business,v_actor,'pos.'||p_action,v_result);
 return v_result;
end $function$
;

revoke all on function pronto_private.merchant_action_core(text,jsonb,jsonb) from public,anon,authenticated;
create or replace function pronto_private.merchant_action(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' set timezone='Africa/Maputo' as $$
begin
 return pronto_private.merchant_action_core(p_action,p_data,null);
end $$;

create function pronto_private.restaurant_complete_tab_sale(p_tab uuid,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare t pronto_private.restaurant_tabs%rowtype; result jsonb; lines jsonb; r record; normal_items jsonb;
begin
 select * into t from pronto_private.restaurant_tabs where id=p_tab;
 if not found or t.state<>'open' or t.business_id is distinct from (p_data->>'business_id')::uuid
  or t.branch_id is distinct from (p_data->>'branch_id')::uuid then
  raise exception 'restaurant_access_denied' using errcode='42501'; end if;
 lines:=pronto_private.restaurant_tab_charge_lines(p_tab);
 if exists(select 1 from pronto_private.restaurant_tab_items i
  join public.pronto_products p on p.id=i.product_id and p.business_id=t.business_id and p.branch_id=t.branch_id
  where i.tab_id=p_tab and i.guest_order_id is not null
   and i.counter_status is distinct from 'cancelled' and i.kitchen_status is distinct from 'cancelled'
   and (p.unit is distinct from i.unit or (not p.allow_fractional and i.quantity<>trunc(i.quantity)))) then
  raise exception 'restaurant_product_changed' using errcode='40001'; end if;
 -- Keep the ordinary request bounded; the potentially longer names/extras live
 -- only in the separately supplied database-owned snapshots, never user input.
 select jsonb_agg(jsonb_build_object('product_id',el->'product_id','quantity',el->'quantity') order by ord)
  into normal_items from jsonb_array_elements(lines) with ordinality x(el,ord);
 p_data:=jsonb_set(p_data,'{items}',coalesce(normal_items,'[]'::jsonb));
 if not exists(select 1 from pronto_private.restaurant_tab_items where tab_id=p_tab and guest_order_id is not null) then
  -- The ordinary merchant path and its original request hash remain unchanged.
  return public.pronto_merchant_action('sale_complete',p_data);
 end if;
 -- A short shared table lock also covers the absence of a fiscal setting/rule.
 -- This prevents a concurrent insertion/change between fingerprint validation
 -- and apply_sale_fiscal; no fiscal configuration is written here.
 lock table public.pronto_fiscal_settings,public.pronto_fiscal_category_rules in share mode;
 for r in select distinct i.product_id,o.decision_fiscal_snapshot->i.product_id::text fingerprint
  from pronto_private.restaurant_tab_items i join pronto_private.restaurant_guest_orders o on o.id=i.guest_order_id
  where i.tab_id=p_tab and i.counter_status is distinct from 'cancelled' and i.kitchen_status is distinct from 'cancelled'
 loop
  if r.fingerprint is null or r.fingerprint is distinct from
   pronto_private.restaurant_guest_order_fiscal_fingerprint(t.business_id,r.product_id) then
   raise exception 'restaurant_fiscal_changed' using errcode='40001'; end if;
 end loop;
 result:=pronto_private.merchant_action_core('sale_complete',p_data,lines);
 perform pronto_private.apply_sale_fiscal((result->>'sale_id')::uuid);
 return result;
end $$;
revoke all on function pronto_private.restaurant_complete_tab_sale(uuid,jsonb) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.pronto_restaurant_action(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_actor uuid:=(select auth.uid()); v_business uuid; v_branch uuid; v_role text;
 v_id uuid; v_tab_id uuid; v_table uuid; v_product uuid; v_name text; v_note text;
 v_qty numeric; v_kitchen boolean; v_status text; v_next text; v_payment text; v_cash bigint;
 v_total bigint; v_items jsonb; v_sale jsonb; v_payment_data jsonb; v_result jsonb;
 v_tab pronto_private.restaurant_tabs%rowtype; v_line pronto_private.restaurant_tab_items%rowtype;
 v_p public.pronto_products%rowtype;
begin
 if jsonb_typeof(p_data) is distinct from 'object' or pg_column_size(p_data)>4096 then
  raise exception 'restaurant_invalid' using errcode='22023';
 end if;
 v_business:=(p_data->>'business_id')::uuid;
 v_branch:=(p_data->>'branch_id')::uuid;
 v_role:=pronto_private.restaurant_role(v_business,v_branch);
 if v_role='comanda' and coalesce(p_action,'') not in
  ('tab_open','item_add','bill_request','bill_resume','counter_cancel','tab_cancel') then
  raise exception 'restaurant_access_denied' using errcode='42501';
 end if;
 v_id:=(p_data->>'operation_id')::uuid;
 v_tab_id:=(p_data->>'tab_id')::uuid;
 if p_action in ('table_create','tab_open','item_add','tab_pay') and v_id is null then
  raise exception 'restaurant_invalid' using errcode='22023';
 end if;

 if p_action='table_create' then
  if v_role not in ('owner','manager') then raise exception 'restaurant_access_denied' using errcode='42501'; end if;
  v_name:=nullif(btrim(p_data->>'name'),'');
  if v_name is null or length(v_name)>60 then raise exception 'restaurant_name_required' using errcode='22023'; end if;
  insert into pronto_private.restaurant_tables(id,business_id,branch_id,name)
  values(v_id,v_business,v_branch,v_name) on conflict(id) do nothing;
  if not exists(select 1 from pronto_private.restaurant_tables m where m.id=v_id and m.name=v_name
   and m.business_id=v_business and m.branch_id=v_branch) then raise exception 'restaurant_conflict' using errcode='22023'; end if;
  return jsonb_build_object('id',v_id);
 end if;

 if p_action='tab_open' then
  v_table:=nullif(p_data->>'table_id','')::uuid;
  v_name:=nullif(btrim(p_data->>'customer_label'),'');
  if (v_table is null and v_name is null) or length(v_name)>60 or (v_table is not null and not exists(
   select 1 from pronto_private.restaurant_tables m where m.id=v_table and m.business_id=v_business and m.branch_id=v_branch)) then
   raise exception 'restaurant_name_required' using errcode='22023';
  end if;
  insert into pronto_private.restaurant_tabs(id,business_id,branch_id,table_id,customer_label,opened_by)
  values(v_id,v_business,v_branch,v_table,v_name,v_actor) on conflict(id) do nothing;
  if not exists(select 1 from pronto_private.restaurant_tabs t where t.id=v_id and t.opened_by=v_actor
   and t.business_id=v_business and t.branch_id=v_branch and t.table_id is not distinct from v_table
   and t.customer_label is not distinct from v_name) then raise exception 'restaurant_conflict' using errcode='22023'; end if;
  return jsonb_build_object('id',v_id);
 end if;

 select * into v_tab from pronto_private.restaurant_tabs t where t.id=v_tab_id
  and t.business_id=v_business and t.branch_id=v_branch for update;
 if not found then raise exception 'restaurant_access_denied' using errcode='42501'; end if;

 if p_action='tab_pay' then
  v_payment:=p_data->>'method';
  v_cash:=(p_data->>'cash_received_cents')::bigint;
  v_payment_data:=jsonb_build_object('method',v_payment,'cash',v_cash,'quote',p_data->'expected_total_cents',
   'actor',v_actor,'session',p_data->'session_id','reference',p_data->'reference','confirmed',p_data->'confirmed');
  if v_tab.state='paid' and v_tab.payment_key=v_id and v_tab.payment_request=v_payment_data then
   select jsonb_build_object('sale_id',a.id,'total_cents',a.total_cents,
    'change_cents',case when v_payment='cash' then v_cash-a.total_cents else 0 end,'duplicate',true)
   into v_result from public.pronto_sales a where a.id=v_tab.sale_id and a.business_id=v_business;
   return v_result;
  end if;
 end if;
 if v_tab.state<>'open' then raise exception 'restaurant_tab_closed' using errcode='22023'; end if;

 case p_action
 when 'item_add' then
  v_product:=(p_data->>'product_id')::uuid;
  v_note:=nullif(btrim(p_data->>'kitchen_note'),'');
  v_kitchen:=coalesce((p_data->>'send_to_kitchen')::boolean,false);
  v_status:=case when v_kitchen then 'queued' end;
  if coalesce(p_data->>'quantity','') !~ '^[0-9]{1,7}(\.[0-9]{1,3})?$'
   or length(v_note)>180 then raise exception 'restaurant_invalid_item' using errcode='22023'; end if;
  v_qty:=(p_data->>'quantity')::numeric;
  select * into v_line from pronto_private.restaurant_tab_items where id=v_id;
  if found then
   if v_line.tab_id<>v_tab_id or v_line.added_by<>v_actor or v_line.product_id is distinct from v_product
    or v_line.quantity<>v_qty or v_line.kitchen_note is distinct from v_note
    or (v_line.kitchen_status is not null)<>v_kitchen then
    raise exception 'restaurant_conflict' using errcode='22023';
   end if;
   return jsonb_build_object('id',v_id);
  end if;
  if v_tab.bill_requested_at is not null then raise exception 'restaurant_bill_pending' using errcode='22023'; end if;
  select * into v_p from public.pronto_products p where p.id=v_product and p.business_id=v_business
   and p.branch_id=v_branch and p.active;
  if not found or v_qty<=0 or v_qty>1000000 or
   (not v_p.allow_fractional and v_qty<>trunc(v_qty)) or
   (select count(*) from pronto_private.restaurant_tab_items where tab_id=v_tab_id)>=100 then
   raise exception 'restaurant_invalid_item' using errcode='22023';
  end if;
  insert into pronto_private.restaurant_tab_items(id,tab_id,product_id,product_name,quantity,unit,added_by,kitchen_status,kitchen_note,counter_status)
  values(v_id,v_tab_id,v_product,v_p.name,v_qty,v_p.unit,v_actor,v_status,v_note,case when not v_kitchen then 'pending' end);
  return jsonb_build_object('id',v_id);
 when 'bill_request', 'bill_resume' then
  if p_action='bill_request' then
   if not exists(select 1 from pronto_private.restaurant_tab_items
    where tab_id=v_tab_id and counter_status is distinct from 'cancelled') then
    raise exception 'restaurant_empty' using errcode='22023';
   end if;
   update pronto_private.restaurant_tabs set bill_requested_at=now(),bill_requested_by=v_actor
    where id=v_tab_id and bill_requested_at is null;
  else
   update pronto_private.restaurant_tabs set bill_requested_at=null,bill_requested_by=null
    where id=v_tab_id and bill_requested_at is not null;
  end if;
  if found then
   insert into public.pronto_audit_events(business_id,actor_id,event,payload)
    values(v_business,v_actor,'restaurant.'||p_action,jsonb_build_object('tab_id',v_tab_id,'branch_id',v_branch));
  end if;
  return jsonb_build_object('id',v_tab_id);
 when 'counter_deliver','counter_cancel','counter_review' then
  if (p_action='counter_deliver' and v_role='comanda') or
   (p_action='counter_review' and v_role not in ('owner','manager')) then
   raise exception 'restaurant_access_denied' using errcode='42501';
  end if;
  select * into v_line from pronto_private.restaurant_tab_items
   where id=(p_data->>'item_id')::uuid and tab_id=v_tab_id for update;
  if not found or v_line.counter_status is null then raise exception 'restaurant_counter_invalid' using errcode='22023'; end if;
  if p_action='counter_deliver' then
   if v_line.counter_status='delivered' and v_line.delivered_by=v_actor then
    return jsonb_build_object('id',v_line.id);
   end if;
   if v_line.counter_status<>'pending' then raise exception 'restaurant_counter_invalid' using errcode='22023'; end if;
   update pronto_private.restaurant_tab_items set counter_status='delivered',delivered_at=now(),delivered_by=v_actor
    where id=v_line.id;
  elsif p_action='counter_cancel' then
   v_note:=btrim(p_data->>'reason');
   if v_note is null or length(v_note) not between 3 and 180 then
    raise exception 'restaurant_counter_reason_required' using errcode='22023';
   end if;
   if v_line.counter_status in ('cancelled','cancel_review') and v_line.cancelled_by=v_actor
    and v_line.cancel_reason=v_note then return jsonb_build_object('id',v_line.id); end if;
   if v_line.counter_status not in ('pending','delivered') then
    raise exception 'restaurant_counter_invalid' using errcode='22023';
   end if;
   update pronto_private.restaurant_tab_items set
    counter_status=case when v_line.counter_status='pending' then 'cancelled' else 'cancel_review' end,
    cancel_requested_at=now(),cancelled_by=v_actor,cancel_reason=v_note,
    cancel_reviewed_at=null,cancel_reviewed_by=null,cancel_resolution=null
    where id=v_line.id;
  else
   v_next:=p_data->>'resolution';
   if coalesce(v_next,'') not in ('returned','loss','reject') then
    raise exception 'restaurant_counter_invalid' using errcode='22023';
   end if;
   if v_line.cancel_reviewed_by=v_actor and v_line.cancel_resolution=v_next then
    return jsonb_build_object('id',v_line.id);
   end if;
   if v_line.counter_status<>'cancel_review' then raise exception 'restaurant_counter_invalid' using errcode='22023'; end if;
   if v_next='loss' then
    select * into v_p from public.pronto_products where id=v_line.product_id
     and business_id=v_business and branch_id=v_branch and unit=v_line.unit for update;
    if not found then raise exception 'product_unavailable' using errcode='22023'; end if;
    perform pronto_private.inventory_action('inventory_adjust',jsonb_build_object(
     'business_id',v_business,'branch_id',v_branch,'product_id',v_line.product_id,
     'expected_revision',v_p.revision,'delta',-v_line.quantity,
     'reason','Perda de comanda '||v_tab_id::text||' · artigo '||v_line.id::text));
   end if;
   update pronto_private.restaurant_tab_items set counter_status=case when v_next='reject' then 'delivered' else 'cancelled' end,
    cancel_reviewed_at=now(),cancel_reviewed_by=v_actor,cancel_resolution=v_next where id=v_line.id;
  end if;
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(v_business,v_actor,'restaurant.'||p_action,jsonb_build_object('tab_id',v_tab_id,'branch_id',v_branch,
    'item_id',v_line.id,'reason',v_note,'resolution',v_next));
  return jsonb_build_object('id',v_line.id);
 when 'kitchen_update' then
  v_next:=p_data->>'status';
  select * into v_line from pronto_private.restaurant_tab_items
   where id=(p_data->>'item_id')::uuid and tab_id=v_tab_id for update;
  if not found or v_line.kitchen_status is null or coalesce(v_next,'') not in ('preparing','ready') then
   raise exception 'restaurant_invalid_kitchen_status' using errcode='22023';
  end if;
  if v_next<>v_line.kitchen_status then
   if (v_line.kitchen_status,v_next) not in (('queued','preparing'),('preparing','ready')) then
    raise exception 'restaurant_invalid_kitchen_status' using errcode='22023';
   end if;
   update pronto_private.restaurant_tab_items set kitchen_status=v_next,kitchen_updated_by=v_actor,kitchen_updated_at=now()
    where id=v_line.id;
  end if;
  return jsonb_build_object('id',v_line.id);
 when 'tab_cancel' then
  if exists(select 1 from pronto_private.restaurant_tab_items where tab_id=v_tab_id and counter_status is distinct from 'cancelled') then
   raise exception 'restaurant_not_empty' using errcode='22023';
  end if;
  update pronto_private.restaurant_tabs set state='cancelled',closed_at=now() where id=v_tab_id;
  return jsonb_build_object('id',v_tab_id);
 when 'tab_pay' then
  if coalesce(v_payment,'') not in ('cash','mpesa','emola','transfer') or
   (v_payment='cash' and v_cash is null) or length(p_data->>'reference')>128 or
   (v_payment<>'cash' and p_data->'confirmed' is distinct from 'true'::jsonb) then
   raise exception 'restaurant_payment_required' using errcode='22023';
  end if;
  if exists(select 1 from pronto_private.restaurant_tab_items
   where tab_id=v_tab_id and kitchen_status in ('queued','preparing')) then
   raise exception 'restaurant_kitchen_pending' using errcode='22023';
  end if;
  if exists(select 1 from pronto_private.restaurant_tab_items where tab_id=v_tab_id
   and counter_status in ('pending','cancel_review')) then
   raise exception 'restaurant_counter_pending' using errcode='22023';
  end if;
  -- Preserve the regular checkout lock order before reading the final price.
  perform pg_advisory_xact_lock(hashtextextended(v_business::text||':'||v_id::text,0));
  if nullif(p_data->>'session_id','') is not null then
   perform 1 from public.pronto_cash_sessions s where s.id=(p_data->>'session_id')::uuid
    and s.business_id=v_business and s.branch_id=v_branch and s.operator_id=v_actor
    and s.status='open' and s.blocked_at is null and s.close_requested_at is null for update;
   if not found then raise exception 'cash_session_unavailable' using errcode='22023'; end if;
  end if;
  perform 1 from public.pronto_products p where p.business_id=v_business and p.branch_id=v_branch
   and p.id in (select product_id from pronto_private.restaurant_tab_items where tab_id=v_tab_id and counter_status is distinct from 'cancelled')
   order by p.id for update;
  v_items:=pronto_private.restaurant_tab_charge_lines(v_tab_id);
  select sum((el->>'line_total_cents')::bigint) into v_total from jsonb_array_elements(v_items) el;
  if v_total is null or v_total is distinct from (p_data->>'expected_total_cents')::bigint then
   raise exception 'restaurant_total_changed' using errcode='22023';
  end if;
  v_sale:=pronto_private.restaurant_complete_tab_sale(v_tab_id,jsonb_build_object(
   'business_id',v_business,'branch_id',v_branch,'session_id',p_data->'session_id',
   'idempotency_key',v_id,'discount_cents',0,'items',v_items,
   'cash_received_cents',case when v_payment='cash' then v_cash else 0 end,
   'allocations',jsonb_build_array(jsonb_build_object('method',v_payment,'amount_cents',v_total,
    'reference',coalesce(p_data->>'reference','')))));
  if (v_sale->>'duplicate')::boolean is true then
   raise exception 'restaurant_conflict' using errcode='22023';
  end if;
  update pronto_private.restaurant_tabs set state='paid',closed_at=now(),sale_id=(v_sale->>'sale_id')::uuid,
   payment_key=v_id,payment_request=v_payment_data where id=v_tab_id;
  return v_sale;
 else
  raise exception 'restaurant_invalid' using errcode='22023';
 end case;
end $function$
;
CREATE OR REPLACE FUNCTION public.pronto_restaurant_snapshot(p_business uuid, p_branch uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
   'id',t.id,'table_id',t.table_id,'label',coalesce(m.name,t.customer_label),'customer_label',t.customer_label,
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
    select coalesce((select sum((el->>'line_total_cents')::bigint)
     from jsonb_array_elements(pronto_private.restaurant_tab_charge_lines(t.id)) el),0) as total,
     coalesce((select jsonb_agg(jsonb_build_object(
      'id',i.id,'product_name',i.product_name,'quantity',i.quantity,'unit',i.unit,
      'source',case when i.guest_order_id is not null then 'qr' else 'staff' end,
      'guest_order_id',i.guest_order_id,'guest_line_index',i.guest_line_index,'service_sector',i.service_sector,
      'extras',case when i.guest_order_id is not null then coalesce((select jsonb_agg(
       jsonb_build_object('name',ex->>'name','quantity',ex->'quantity') order by n)
       from jsonb_array_elements(o.items->i.guest_line_index->'extras') with ordinality x(ex,n)),'[]'::jsonb) else '[]'::jsonb end,
      'unit_total_cents',case when v_role<>'comanda' and i.guest_order_id is not null
       then (o.items->i.guest_line_index->>'unit_total_cents')::bigint end,
      'line_total_cents',case when v_role<>'comanda' and i.guest_order_id is not null
       then (o.items->i.guest_line_index->>'line_total_cents')::bigint end,
      'counter_status',i.counter_status,'delivered_at',i.delivered_at,'delivered_by',dp.display_name,
      'cancel_requested_at',i.cancel_requested_at,'cancelled_by',cp.display_name,'cancel_reason',i.cancel_reason,
      'cancel_reviewed_at',i.cancel_reviewed_at,'cancel_reviewed_by',rp.display_name,'cancel_resolution',i.cancel_resolution,
      'kitchen_status',i.kitchen_status,'kitchen_note',i.kitchen_note,'added_at',i.added_at,
      'kitchen_started_at',i.kitchen_started_at,
      'kitchen_ready_at',coalesce(i.kitchen_ready_at,case when i.kitchen_status='ready' then i.kitchen_updated_at end),
      'kitchen_cancelled_at',case when i.kitchen_status='cancelled' then i.kitchen_updated_at end)
      order by i.added_at,i.id) from pronto_private.restaurant_tab_items i
      left join pronto_private.restaurant_guest_orders o on o.id=i.guest_order_id
      left join public.pronto_profiles dp on dp.user_id=i.delivered_by
      left join public.pronto_profiles cp on cp.user_id=i.cancelled_by
      left join public.pronto_profiles rp on rp.user_id=i.cancel_reviewed_by where i.tab_id=t.id),'[]'::jsonb) as list
   ) items),'[]'::jsonb));
end $function$
;

-- This capability appears only after payment and read totals use the same
-- snapshots. The earlier decision migration fails closed until this is installed.
create function pronto_private.restaurant_guest_checkout_ready()
returns boolean language sql immutable security invoker set search_path='' as $$ select true $$;
revoke all on function pronto_private.restaurant_guest_checkout_ready() from public,anon,authenticated;
-- Several digital variants can refer to one product. Full-return detection
-- must compare the total sold quantity for that product with total returns.
CREATE OR REPLACE FUNCTION pronto_private.return_action(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET "TimeZone" TO 'Africa/Maputo'
AS $function$
declare
 v_actor uuid:=(select auth.uid());v_business uuid:=(p_data->>'business_id')::uuid;
 v_branch uuid:=(p_data->>'branch_id')::uuid;v_role text;
 v_sale_id uuid:=(p_data->>'sale_id')::uuid;v_session uuid:=nullif(p_data->>'session_id','')::uuid;
 v_key uuid:=(p_data->>'idempotency_key')::uuid;
 v_reason text:=pg_catalog.btrim(p_data->>'reason');v_method text:=p_data->>'method';
 v_reference text:=nullif(pg_catalog.btrim(p_data->>'reference'),'');
 v_existing record;v_sale record;v_refund uuid;v_data jsonb:=p_data->'items';
 v_entry record;v_product uuid;v_unit text;v_qty numeric(16,3);
 v_seen uuid[]:='{}'::uuid[];v_sold numeric(16,3);v_refunded numeric(16,3);
 v_gross numeric:=0;v_total_gross numeric;v_partial_amount bigint;v_remaining bigint;
 v_amount bigint;v_tax_parts jsonb;v_cash_balance bigint;v_batch uuid;v_expiry date;
 v_everything boolean;v_result jsonb;
begin
 perform pronto_private.require_branch((nullif(p_data->>'business_id',''))::uuid,(nullif(p_data->>'branch_id',''))::uuid);
 if v_actor is null or p_data is null or pg_catalog.jsonb_typeof(p_data)<>'object'
  or pg_catalog.pg_column_size(p_data)>32768 or v_business is null or v_branch is null then
  raise exception 'invalid_request' using errcode='22023';end if;
 v_role:=pronto_private.member_role(v_business);
 if v_role not in('owner','manager') or v_role is null then
  raise exception 'return_permission' using errcode='42501';end if;
 if not exists(select 1 from public.pronto_branches where business_id=v_business and id=v_branch and active) then
  raise exception 'branch_unavailable' using errcode='22023';end if;
 if p_action<>'return_confirm' or v_sale_id is null or v_key is null or
  v_reason is null or length(v_reason) not between 3 and 250 or
  v_method not in('cash','mpesa','emola','transfer') or
  (v_method<>'cash' and v_reference is null) or length(coalesce(v_reference,''))>128 or
  coalesce((p_data->>'manually_confirmed')::boolean,false) is not true or
  pg_catalog.jsonb_typeof(v_data)<>'array' or
  pg_catalog.jsonb_array_length(v_data) not between 1 and 100 then
  raise exception 'invalid_return' using errcode='22023';end if;

 -- Returned medicines cannot automatically become sellable stock until a
 -- supervised pharmacy reverse-logistics process is homologated.
 if exists(select 1 from public.pronto_businesses
      where id=v_business and business_type='pharmacy') and exists(
   select 1 from pg_catalog.jsonb_array_elements(v_data) e(item)
    where coalesce((e.item->>'resellable')::boolean,false)
 ) then
  raise exception 'pharmacy_return_restock_requires_quarantine' using errcode='42501';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('return:'||v_business::text||':'||v_key::text,0));
 select id,request_hash into v_existing from public.pronto_return_headers
  where business_id=v_business and idempotency_key=v_key;
 if found then
  if v_existing.request_hash<>pg_catalog.md5(p_data::text) then raise exception 'idempotency_conflict' using errcode='22023';end if;
  return pg_catalog.jsonb_build_object('return_id',v_existing.id,'duplicate',true);
 end if;
 select * into v_sale from public.pronto_sales where business_id=v_business and branch_id=v_branch and id=v_sale_id for update;
 if not found or v_sale.status<>'completed' or v_sale.method='credit' then
  raise exception 'return_sale_unavailable' using errcode='22023';end if;
 if exists(select 1 from public.pronto_refunds where business_id=v_business and sale_id=v_sale_id) then
  raise exception 'historic_refund_exists' using errcode='22023';end if;
 -- Match checkout's cash-session -> ordered-products lock order. The balance
 -- is still checked below, after calculating the exact refund, under this lock.
 if v_method='cash' then
  perform 1 from public.pronto_cash_sessions where business_id=v_business and branch_id=v_branch
   and id=v_session and operator_id=v_actor and status='open'
   and blocked_at is null and close_requested_at is null for update;
  if not found then raise exception 'cash_session_unavailable' using errcode='22023';end if;
 end if;
 -- Lock products in deterministic order to protect from simultaneous inventory writes.
 for v_entry in select distinct (el->>'product_id')::uuid id from pg_catalog.jsonb_array_elements(v_data) el order by id loop
  perform 1 from public.pronto_products where business_id=v_business and branch_id=v_branch and id=v_entry.id for update;
  if not found then raise exception 'return_product_unavailable' using errcode='22023';end if;
 end loop;
 for v_entry in select el as item from pg_catalog.jsonb_array_elements(v_data) el loop
  v_product:=(v_entry.item->>'product_id')::uuid;
  v_qty:=(v_entry.item->>'quantity')::numeric;
  v_expiry:=nullif(v_entry.item->>'expires_on','')::date;
  if v_product is null or v_product=any(v_seen) or v_qty is null
   or v_qty<=0 or v_qty>1000000 or v_qty<>round(v_qty,3) or
   (coalesce((v_entry.item->>'resellable')::boolean,false) and
    v_expiry is not null and v_expiry<=current_date) then
   raise exception 'invalid_return_item' using errcode='22023';end if;
  v_seen:=pg_catalog.array_append(v_seen,v_product);
  select p.unit into v_unit from public.pronto_products p where p.id=v_product;
  if v_unit in('un','caixa','pacote','saco','rolo','par','conjunto') and v_qty<>trunc(v_qty) then
   raise exception 'integer_quantity_required' using errcode='22023';end if;
  select coalesce(sum(i.qty),0),coalesce(sum(i.line_total_cents),0)
   into v_sold,v_total_gross from public.pronto_sale_items i
   where i.business_id=v_business and i.sale_id=v_sale_id and i.product_id=v_product;
  select coalesce(sum(l.qty),0) into v_refunded from public.pronto_return_lines l
   join public.pronto_return_headers h on h.id=l.return_id and h.business_id=l.business_id
   where h.business_id=v_business and h.sale_id=v_sale_id and l.product_id=v_product;
  if v_sold=0 or v_refunded+v_qty>v_sold then raise exception 'return_over_sold' using errcode='22023';end if;
  if v_sale.fiscal_snapshot is not null then
   v_tax_parts:=pronto_private.return_fiscal_parts(v_business,v_sale_id,v_product,v_qty,null);
   v_gross:=v_gross+(v_tax_parts->>'net')::numeric+(v_tax_parts->>'vat')::numeric;
  else v_gross:=v_gross+round(v_total_gross*v_qty/v_sold);end if;
 end loop;
 select v_sale.total_cents-coalesce(sum(h.amount_cents),0) into v_remaining
  from public.pronto_return_headers h where h.business_id=v_business and h.sale_id=v_sale_id;
 -- Sales always have subtotal > 0; allocate existing discounts proportionally.
 if v_sale.fiscal_snapshot is not null then
  v_partial_amount:=v_gross::bigint;
  if v_partial_amount>v_remaining then raise exception 'fiscal_return_exceeds_balance';end if;
  v_amount:=v_partial_amount;
 else
  v_partial_amount:=round(v_sale.total_cents*v_gross/v_sale.subtotal_cents)::bigint;
  v_amount:=least(v_remaining,v_partial_amount);
 end if;
 if v_amount<=0 then raise exception 'return_value_exhausted' using errcode='22023';end if;
 if v_method='cash' then
  -- Prevent a confirmed cash refund that would exceed the expected cash drawer balance.
  select s.opening_cash_cents+coalesce((
   select sum(p.amount_cents) from public.pronto_payment_allocations p
   join public.pronto_sales sa on sa.id=p.sale_id and sa.business_id=p.business_id
   where p.business_id=v_business and sa.session_id=v_session and p.method='cash'),0)+
   coalesce((select sum(dp.amount_cents) from public.pronto_debt_payments dp
    where dp.business_id=v_business and dp.session_id=v_session and dp.method='cash'),0)+
   coalesce((select sum(case when m.direction='in' then m.amount_cents else -m.amount_cents end)
    from public.pronto_cash_movements m where m.business_id=v_business and m.session_id=v_session),0)
   into v_cash_balance from public.pronto_cash_sessions s where s.id=v_session;
  if v_cash_balance<v_amount then raise exception 'cash_refund_exceeds_drawer' using errcode='22023';end if;
 end if;
 insert into public.pronto_return_headers(business_id,branch_id,sale_id,actor_id,session_id,
  amount_cents,method,reason,reference,idempotency_key,request_hash,manually_confirmed)
  values(v_business,v_branch,v_sale_id,v_actor,v_session,v_amount,v_method,v_reason,v_reference,v_key,pg_catalog.md5(p_data::text),true)
  returning id into v_refund;
 for v_entry in select el as item from pg_catalog.jsonb_array_elements(v_data) el loop
  v_product:=(v_entry.item->>'product_id')::uuid;
  v_qty:=(v_entry.item->>'quantity')::numeric;
  v_batch:=null;
  if coalesce((v_entry.item->>'resellable')::boolean,false) then
   v_expiry:=nullif(v_entry.item->>'expires_on','')::date;
   insert into public.pronto_batches(business_id,product_id,lot_number,expires_on,qty)
    values(v_business,v_product,'DEV-'||left(v_refund::text,8),v_expiry,v_qty) returning id into v_batch;
   update public.pronto_products set stock=stock+v_qty,revision=revision+1 where id=v_product;
   insert into public.pronto_stock_movements(business_id,product_id,batch_id,actor_id,kind,qty_delta,reference_id,reason)
    values(v_business,v_product,v_batch,v_actor,'refund',v_qty,v_refund,v_reason);
  end if;
  insert into public.pronto_return_lines(business_id,return_id,product_id,qty,resellable,batch_id)
   values(v_business,v_refund,v_product,v_qty,coalesce((v_entry.item->>'resellable')::boolean,false),v_batch);
 end loop;
 if v_method='cash' then
  insert into public.pronto_cash_movements(business_id,session_id,actor_id,direction,amount_cents,reason)
   values(v_business,v_session,v_actor,'out',v_amount,'Devolução: '||left(v_reason,120));
 end if;
 select not exists(
  select 1 from (select product_id,sum(qty) qty from public.pronto_sale_items
   where sale_id=v_sale_id and business_id=v_business group by product_id) i
   where i.qty>(select coalesce(sum(l.qty),0) from public.pronto_return_lines l
    join public.pronto_return_headers h on h.id=l.return_id and h.business_id=l.business_id
    where h.sale_id=v_sale_id and h.business_id=v_business and l.product_id=i.product_id))
 into v_everything;
 if v_everything then update public.pronto_sales set status='refunded' where id=v_sale_id;end if;
 v_result:=pg_catalog.jsonb_build_object('return_id',v_refund,'amount_cents',v_amount,
  'fully_returned',v_everything,'duplicate',false,'external_refund_sent',false);
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
  values(v_business,v_actor,'pos.return_confirm',v_result);
 return v_result;
end $function$
;
-- The existing returns UI operates per product, so several accepted variants
-- must appear as one product quantity, matching return_action/return_fiscal_parts.
create or replace function pronto_private.return_snapshot(p_business uuid,p_branch uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_role text;
begin
 perform pronto_private.require_branch(p_business,p_branch);
 v_role:=pronto_private.member_role(p_business);
 if v_role not in('owner','manager') or v_role is null then
  raise exception 'return_permission' using errcode='42501';end if;
 if not exists(select 1 from public.pronto_branches where business_id=p_business and id=p_branch and active) then
  raise exception 'branch_unavailable' using errcode='22023';end if;
 return jsonb_build_object(
  'sales',coalesce((select jsonb_agg(jsonb_build_object(
   'id',s.id,'total_cents',s.total_cents,'method',s.method,'created_at',s.created_at,'status',s.status,
   'items',coalesce((select jsonb_agg(jsonb_build_object(
    'product_id',i.product_id,'name',case when i.variant_count>1 then p.name||' (variantes)' else i.snapshot_name end,
    'qty',i.qty,'unit',p.unit,'unit_price_cents',i.unit_price_cents,'variant_count',i.variant_count,
    'returned_qty',coalesce((select sum(l.qty) from public.pronto_return_lines l
     join public.pronto_return_headers h on h.id=l.return_id and h.business_id=l.business_id
     where h.business_id=p_business and h.sale_id=s.id and l.product_id=i.product_id),0)) order by i.snapshot_name)
    from (select product_id,sum(qty) qty,max(snapshot_name) snapshot_name,
     case when count(*)=1 then max(unit_price_cents) else round(sum(line_total_cents)/sum(qty))::bigint end unit_price_cents,count(*) variant_count
     from public.pronto_sale_items where business_id=p_business and sale_id=s.id group by product_id) i
    join public.pronto_products p on p.id=i.product_id and p.business_id=p_business),'[]'::jsonb)) order by s.created_at desc)
   from (select * from public.pronto_sales z where z.business_id=p_business and z.branch_id=p_branch
    and z.method<>'credit' and z.status in('completed','refunded') order by z.created_at desc limit 200) s),'[]'::jsonb),
  'returns',coalesce((select jsonb_agg(jsonb_build_object(
   'id',r.id,'sale_id',r.sale_id,'amount_cents',r.amount_cents,
   'net_amount_cents',r.net_amount_cents,'vat_amount_cents',r.vat_amount_cents,
   'method',r.method,'reason',r.reason,'reference',r.reference,'created_at',r.created_at,
   'manually_confirmed',r.manually_confirmed) order by r.created_at desc)
   from (select * from public.pronto_return_headers z where z.business_id=p_business and z.branch_id=p_branch
    order by z.created_at desc limit 200) r),'[]'::jsonb),'generated_at',now());
end $$;
-- The deployed fiscal engine already uses cumulative per-product refunds.
-- Record those exact existing definitions here as dependencies: fresh installs
-- must have the same variant-safe calculation as the tested deployed database.
CREATE OR REPLACE FUNCTION pronto_private.fiscal_return_delta(p_total bigint, p_sold numeric, p_before numeric, p_qty numeric, p_already bigint)
 RETURNS bigint
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare target bigint;
begin
 if p_total is null or p_sold is null or p_before is null or p_qty is null or p_already is null or p_total<0 or p_sold<=0 or p_before<0 or p_qty<=0 or p_before+p_qty>p_sold or p_already<0 then raise exception 'fiscal_return_quantity_invalid';end if;
 target:=round(p_total::numeric*(p_before+p_qty)/p_sold)::bigint;
 if target<p_already or target>p_total then raise exception 'fiscal_return_historical_mismatch';end if;
 return target-p_already;
end $function$;
revoke all on function pronto_private.fiscal_return_delta(bigint,numeric,numeric,numeric,bigint) from public,anon,authenticated;
grant execute on function pronto_private.fiscal_return_delta(bigint,numeric,numeric,numeric,bigint) to authenticated;
CREATE OR REPLACE FUNCTION pronto_private.return_fiscal_parts(p_business uuid, p_sale uuid, p_product uuid, p_qty numeric, p_exclude uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare sold numeric; n bigint; v bigint; before_qty numeric; before_n bigint; before_v bigint; missing bigint;
begin
 select coalesce(sum(qty),0),sum(net_amount_cents),sum(vat_amount_cents),count(*) filter(where net_amount_cents is null or vat_amount_cents is null) into sold,n,v,missing from public.pronto_sale_items where business_id=p_business and sale_id=p_sale and product_id=p_product;
 if missing<>0 or n is null or v is null then raise exception 'fiscal_return_snapshot_missing';end if;
 select coalesce(sum(l.qty),0),coalesce(sum(l.net_amount_cents),0),coalesce(sum(l.vat_amount_cents),0),count(*) filter(where l.net_amount_cents is null or l.vat_amount_cents is null) into before_qty,before_n,before_v,missing from public.pronto_return_lines l join public.pronto_return_headers h on h.id=l.return_id and h.business_id=l.business_id where h.business_id=p_business and h.sale_id=p_sale and l.product_id=p_product and (p_exclude is null or h.id<>p_exclude);
 if missing<>0 then raise exception 'fiscal_return_previous_snapshot_missing';end if;
 return jsonb_build_object('net',pronto_private.fiscal_return_delta(n,sold,before_qty,p_qty,before_n),'vat',pronto_private.fiscal_return_delta(v,sold,before_qty,p_qty,before_v));
end $function$;
revoke all on function pronto_private.return_fiscal_parts(uuid,uuid,uuid,numeric,uuid) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION pronto_private.apply_return_fiscal(p_return uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare h public.pronto_return_headers%rowtype; s public.pronto_sales%rowtype; l record; parts jsonb; n bigint:=0; v bigint:=0;
begin
 select * into h from public.pronto_return_headers where id=p_return;
 if not found then raise exception 'fiscal_return_missing';end if;
 perform pronto_private.require_branch(h.business_id,h.branch_id);
 if auth.uid() is null or coalesce(pronto_private.member_role(h.business_id),'') not in ('owner','manager') then raise exception 'fiscal_return_permission';end if;
 select * into s from public.pronto_sales where business_id=h.business_id and id=h.sale_id for update;
 if s.fiscal_snapshot is null then return;end if;
 if h.fiscal_snapshot is not null then return;end if;
 for l in select * from public.pronto_return_lines where business_id=h.business_id and return_id=h.id loop
  parts:=pronto_private.return_fiscal_parts(h.business_id,h.sale_id,l.product_id,l.qty,h.id);
  update public.pronto_return_lines set net_amount_cents=(parts->>'net')::bigint,vat_amount_cents=(parts->>'vat')::bigint where id=l.id and business_id=h.business_id;
  n:=n+(parts->>'net')::bigint;v:=v+(parts->>'vat')::bigint;
 end loop;
 if n+v<>h.amount_cents then raise exception 'fiscal_return_total_mismatch';end if;
 update public.pronto_return_headers set net_amount_cents=n,vat_amount_cents=v,fiscal_snapshot=jsonb_build_object('original_sale_id',h.sale_id,'net_cents',n,'vat_cents',v,'gross_cents',n+v,'calculation','cumulative_original_snapshot_v1') where id=h.id and business_id=h.business_id;
end $function$;
revoke all on function pronto_private.apply_return_fiscal(uuid) from public,anon,authenticated;
grant execute on function pronto_private.apply_return_fiscal(uuid) to authenticated;
notify pgrst,'reload schema';
