-- Phase 11 payment hardening candidate. Exact installed function definitions
-- with scoped changes. No tables, fiscal release, sales or historical data changed.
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
 v_p public.pronto_products%rowtype; v_quote jsonb;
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
  if p_data ? 'quote_fingerprint' then
   v_payment_data:=v_payment_data||jsonb_build_object('quote_fingerprint',p_data->'quote_fingerprint');
  end if;
  if v_tab.state='paid' and v_tab.payment_key=v_id and v_tab.payment_request is distinct from v_payment_data then
   raise exception 'idempotency_conflict' using errcode='22023';
  end if;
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
  if exists(select 1 from pronto_private.restaurant_guest_orders o where o.tab_id=v_tab_id
   and o.business_id=v_business and o.branch_id=v_branch and o.status='pending'
   and pronto_private.restaurant_pending_order_state(o)->>'status'='pending') then
   raise exception 'restaurant_guest_orders_pending' using errcode='22023';
  end if;
  -- Restaurant checkout already uses the server quote; the legacy RPC must
  -- not bypass that requirement. Previously paid requests are recovered above.
  if exists(select 1 from public.pronto_businesses b where b.id=v_business and b.business_type='restaurant') then
   if coalesce(p_data->>'quote_fingerprint','') !~ '^[0-9a-f]{64}$' then
    raise exception 'restaurant_quote_required' using errcode='22023'; end if;
   if p_data-array['business_id','branch_id','tab_id','operation_id','method','cash_received_cents',
     'expected_total_cents','session_id','reference','confirmed','quote_fingerprint']<>'{}'::jsonb then
    raise exception 'restaurant_payment_invalid_fields' using errcode='22023'; end if;
  end if;
  -- Preserve the regular checkout lock order before reading the final price.
  perform pg_advisory_xact_lock(hashtextextended(v_business::text||':'||v_id::text,0));
  if exists(select 1 from public.pronto_sales where business_id=v_business and idempotency_key=v_id) then
   raise exception 'restaurant_conflict' using errcode='22023';
  end if;
  if nullif(p_data->>'session_id','') is not null then
   perform 1 from public.pronto_cash_sessions s where s.id=(p_data->>'session_id')::uuid
    and s.business_id=v_business and s.branch_id=v_branch and s.operator_id=v_actor
    and s.status='open' and s.blocked_at is null and s.close_requested_at is null for update;
   if not found then raise exception 'cash_session_unavailable' using errcode='22023'; end if;
  end if;
  perform 1 from public.pronto_products p where p.business_id=v_business and p.branch_id=v_branch
   and p.id in (select product_id from pronto_private.restaurant_tab_items where tab_id=v_tab_id and counter_status is distinct from 'cancelled')
   order by p.id for update;
  if p_data ? 'quote_fingerprint' then
   if coalesce(p_data->>'quote_fingerprint','') !~ '^[0-9a-f]{64}$' then
    raise exception 'restaurant_quote_required' using errcode='22023';
   end if;
   -- Same cash -> products -> fiscal lock order as the existing sale adapter.
   -- Prices/composition/fiscal settings cannot change between proof and charge.
   lock table public.pronto_fiscal_settings,public.pronto_fiscal_category_rules in share mode;
   v_quote:=pronto_private.restaurant_checkout_quote(v_tab_id);
   if v_quote->>'fingerprint' is distinct from p_data->>'quote_fingerprint' then
    raise exception 'restaurant_quote_changed' using errcode='40001';
   end if;
  end if;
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
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(v_business,v_actor,'restaurant.payment_closed',jsonb_build_object('branch_id',v_branch,
    'tab_id',v_tab_id,'operation_id',v_id,'sale_id',v_sale->'sale_id','method',v_payment,'total_cents',v_total));
  return v_sale;
 else
  raise exception 'restaurant_invalid' using errcode='22023';
 end case;
end $function$;

CREATE OR REPLACE FUNCTION pronto_private.merchant_action_core(p_action text, p_data jsonb, p_restaurant_lines jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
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
 -- Validate input precision before assignment to any scaled storage column.
 v_qty numeric;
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
 v_prev_actor uuid;
 v_prev_branch uuid;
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
   or pg_catalog.jsonb_typeof(v_items) is distinct from 'array'
   or pg_catalog.jsonb_array_length(v_items) not between 1 and 100
   or pg_catalog.jsonb_typeof(v_allocations) is distinct from 'array'
   or pg_catalog.jsonb_array_length(v_allocations) not between 1 and 4
   or v_discount<0 or v_received<0 or v_received>999999999999 then
   raise exception 'invalid_sale' using errcode='22023'; end if;
  v_hash:=pg_catalog.md5(p_data::text||case when p_restaurant_lines is null then '' else ':'||p_restaurant_lines::text end);
  -- Idempotency works even when two browser tabs submit the same request at once.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_business::text||':'||v_key::text,0));
  select s.id,s.request_hash,s.seller_id,s.branch_id into v_prev,v_hash_saved,v_prev_actor,v_prev_branch from public.pronto_sales s
   where s.business_id=v_business and s.idempotency_key=v_key;
  if found then
   if v_hash_saved is distinct from v_hash or v_prev_actor is distinct from v_actor
    or v_prev_branch is distinct from v_branch then raise exception 'idempotency_conflict' using errcode='22023'; end if;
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
  if v_paid<>v_total or v_cash_due>v_received or (v_cash_due=0 and v_received<>0) then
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
end $function$;

CREATE OR REPLACE FUNCTION pronto_private.credit_action(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET "TimeZone" TO 'Africa/Maputo'
AS $function$
declare
 v_actor uuid:=(select auth.uid());
 v_business uuid; v_branch uuid; v_role text; v_result jsonb;
 v_today date:=(now() at time zone 'Africa/Maputo')::date;
 v_customer uuid; v_cust record; v_name text; v_phone text; v_note text;
 v_limit bigint; v_blocked boolean; v_revision int; v_reason text;
 v_cash uuid; v_key uuid; v_hash text; v_prev record; v_sale uuid; v_debt uuid;
 v_items jsonb; v_line record; v_row record; v_batch record;
 v_product uuid; v_qty numeric; v_price bigint; v_stock numeric(16,3); v_unit text; v_pname text;
 v_take numeric(16,3); v_remaining numeric(16,3); v_seen uuid[]:='{}'::uuid[];
 v_subtotal bigint:=0; v_discount bigint; v_total bigint; v_due date; v_outstanding bigint;
 v_amount bigint; v_method text; v_reference text; v_balance bigint; v_d record;
 v_expected bigint; v_counted bigint;
begin

   perform pronto_private.require_branch((p_data->>'business_id')::uuid,(p_data->>'branch_id')::uuid);
   if p_action in ('customer_save','credit_policy','sale_complete','credit_sale')
    and nullif(p_data->>'customer_id','') is not null then
    perform pronto_private.require_branch((p_data->>'business_id')::uuid,(
     select c.branch_id from public.pronto_customers c
     where c.business_id=(p_data->>'business_id')::uuid and c.id=(p_data->>'customer_id')::uuid));
   elsif p_action='debt_payment' then
    perform pronto_private.require_branch((p_data->>'business_id')::uuid,(
     select coalesce(d.branch_id,s.branch_id) from public.pronto_debts d
     join public.pronto_sales s on s.business_id=d.business_id and s.id=d.sale_id
     where d.business_id=(p_data->>'business_id')::uuid and d.id=(p_data->>'debt_id')::uuid));
   end if;
   
 if v_actor is null or p_action is null or p_data is null
    or pg_catalog.jsonb_typeof(p_data)<>'object' or pg_catalog.pg_column_size(p_data)>32768 then
  raise exception 'invalid_request' using errcode='22023';
 end if;
 v_business:=(p_data->>'business_id')::uuid;
 v_branch:=(p_data->>'branch_id')::uuid;
 if v_business is null or v_branch is null then raise exception 'missing_scope' using errcode='22023'; end if;
 v_role:=pronto_private.member_role(v_business);
 if v_role is null then raise exception 'shop_access_required' using errcode='42501'; end if;
 perform 1 from public.pronto_branches where business_id=v_business and id=v_branch and active;
 if not found then raise exception 'branch_unavailable' using errcode='22023'; end if;

 if p_action='customer_save' then
  if v_role not in ('owner','manager','cashier') then raise exception 'customer_permission' using errcode='42501'; end if;
  v_customer:=nullif(p_data->>'customer_id','')::uuid;
  v_name:=pg_catalog.btrim(p_data->>'name');
  v_phone:=nullif(pg_catalog.btrim(p_data->>'phone'),'');
  v_note:=nullif(pg_catalog.btrim(p_data->>'note'),'');
  if v_name is null or length(v_name) not between 1 and 200 or length(coalesce(v_phone,''))>40
   or length(coalesce(v_note,''))>500 then raise exception 'invalid_customer' using errcode='22023'; end if;
  if v_phone is not null and coalesce(pronto_private.normalize_phone(v_phone),'') !~ '^[0-9]{7,15}$' then
   raise exception 'invalid_phone' using errcode='22023'; end if;
  if v_customer is null then
   insert into public.pronto_customers(business_id,branch_id,name,phone,phone_normalized,note)
    values(v_business,v_branch,v_name,v_phone,pronto_private.normalize_phone(v_phone),v_note)
    returning id into v_customer;
  else
   update public.pronto_customers set name=v_name,phone=v_phone,
    phone_normalized=pronto_private.normalize_phone(v_phone),note=v_note,
    active=coalesce((p_data->>'active')::boolean,active),updated_at=now()
    where id=v_customer and business_id=v_business;
   if not found then raise exception 'customer_not_found' using errcode='22023'; end if;
  end if;
  v_result:=pg_catalog.jsonb_build_object('customer_id',v_customer);

 elsif p_action='credit_policy' then
  if v_role not in ('owner','manager') then raise exception 'credit_permission' using errcode='42501'; end if;
  v_customer:=(p_data->>'customer_id')::uuid;
  v_limit:=(p_data->>'credit_limit_cents')::bigint;
  v_blocked:=(p_data->>'credit_blocked')::boolean;
  v_revision:=(p_data->>'expected_revision')::int;
  v_reason:=pg_catalog.btrim(p_data->>'reason');
  if v_customer is null or v_limit is null or v_limit<0 or v_limit>999999999999 or v_blocked is null
   or v_revision is null or v_reason is null or length(v_reason) not between 3 and 250 then
   raise exception 'invalid_credit_policy' using errcode='22023'; end if;
  select * into v_cust from public.pronto_customers where id=v_customer and business_id=v_business for update;
  if not found then raise exception 'customer_not_found' using errcode='22023'; end if;
  if v_cust.credit_revision<>v_revision then raise exception 'revision_conflict' using errcode='40001'; end if;
  update public.pronto_customers set credit_limit_cents=v_limit,credit_blocked=v_blocked,
   credit_revision=credit_revision+1,updated_at=now() where id=v_customer;
  v_result:=pg_catalog.jsonb_build_object('customer_id',v_customer,'revision',v_revision+1,'reason',v_reason,
   'before',pg_catalog.jsonb_build_object('credit_limit_cents',v_cust.credit_limit_cents,'credit_blocked',v_cust.credit_blocked),
   'after',pg_catalog.jsonb_build_object('credit_limit_cents',v_limit,'credit_blocked',v_blocked));

 elsif p_action='sale_complete' then
  -- Non-credit sale with an optional customer, linked in the SAME transaction.
  v_customer:=nullif(p_data->>'customer_id','')::uuid;
  if v_customer is not null then
   select * into v_cust from public.pronto_customers where id=v_customer and business_id=v_business and active;
   if not found then raise exception 'customer_not_found' using errcode='22023'; end if;
  end if;
  v_result:=pronto_private.merchant_action('sale_complete',p_data-'customer_id');
  if v_customer is not null then
   if (v_result->>'duplicate')::boolean is true then
    -- A retry is read-only. It cannot attach a customer to a previous cash
    -- sale or overwrite the customer snapshot after a profile edit.
    if not exists(select 1 from public.pronto_sales s where s.business_id=v_business
     and s.branch_id=v_branch and s.seller_id=v_actor and s.id=(v_result->>'sale_id')::uuid
     and s.customer_id=v_customer) then
     raise exception 'idempotency_conflict' using errcode='22023'; end if;
   else
    update public.pronto_sales set customer_id=v_customer,customer_name_snapshot=v_cust.name,customer_phone_snapshot=v_cust.phone
     where business_id=v_business and branch_id=v_branch and seller_id=v_actor
      and id=(v_result->>'sale_id')::uuid and customer_id is null;
    if not found then raise exception 'idempotency_conflict' using errcode='22023'; end if;
   end if;
  end if;
  return v_result; -- merchant_action already audited the sale

 elsif p_action='credit_sale' then
  if v_role not in ('owner','manager','cashier') then raise exception 'sale_permission' using errcode='42501'; end if;
  v_cash:=(p_data->>'session_id')::uuid;
  v_key:=(p_data->>'idempotency_key')::uuid;
  v_customer:=(p_data->>'customer_id')::uuid;
  v_items:=p_data->'items';
  v_discount:=coalesce((p_data->>'discount_cents')::bigint,0);
  v_due:=(p_data->>'due_on')::date;
  if v_key is null or v_customer is null or v_due is null
   or pg_catalog.jsonb_typeof(v_items) is distinct from 'array'
   or pg_catalog.jsonb_array_length(v_items) not between 1 and 100 or v_discount<0 then
   raise exception 'invalid_sale' using errcode='22023'; end if;
  if v_due<v_today or v_due>v_today+365 then raise exception 'debt_due_date' using errcode='22023'; end if;
  v_hash:=pg_catalog.md5(p_data::text);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_business::text||':'||v_key::text,0));
  select s.id,s.request_hash,s.seller_id,s.branch_id into v_prev from public.pronto_sales s
   where s.business_id=v_business and s.idempotency_key=v_key;
  if found then
   if v_prev.request_hash is distinct from v_hash or v_prev.seller_id is distinct from v_actor
    or v_prev.branch_id is distinct from v_branch then raise exception 'idempotency_conflict' using errcode='22023'; end if;
   select d.id into v_debt from public.pronto_debts d where d.business_id=v_business and d.sale_id=v_prev.id;
   return pg_catalog.jsonb_build_object('sale_id',v_prev.id,'debt_id',v_debt,'duplicate',true);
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
  -- Customer row lock serialises concurrent credit sales/limit checks for that customer.
  select * into v_cust from public.pronto_customers where id=v_customer and business_id=v_business for update;
  if not found or not v_cust.active then raise exception 'debt_customer_required' using errcode='22023'; end if;
  if v_cust.credit_blocked then raise exception 'debt_blocked' using errcode='22023'; end if;
  if exists(select 1 from public.pronto_debts d where d.business_id=v_business and d.customer_id=v_customer
    and d.status='open' and d.balance_cents>0 and d.due_on<v_today) then
   raise exception 'debt_overdue' using errcode='22023'; end if;
  for v_row in select distinct (el->>'product_id')::uuid id from pg_catalog.jsonb_array_elements(v_items) el order by id
  loop
   perform 1 from public.pronto_products p where p.id=v_row.id
    and p.business_id=v_business and p.branch_id=v_branch and p.active for update;
   if not found then raise exception 'product_unavailable' using errcode='22023'; end if;
  end loop;
  for v_line in select el as item from pg_catalog.jsonb_array_elements(v_items) el
  loop
   v_product:=(v_line.item->>'product_id')::uuid;
   v_qty:=(v_line.item->>'quantity')::numeric;
   if v_product=any(v_seen) or v_qty is null or v_qty<=0 or v_qty>1000000 or v_qty<>round(v_qty,3) then
    raise exception 'invalid_sale_item' using errcode='22023'; end if;
   v_seen:=pg_catalog.array_append(v_seen,v_product);
   select p.price_cents,p.stock,p.unit into v_price,v_stock,v_unit from public.pronto_products p
    where p.id=v_product and p.business_id=v_business and p.branch_id=v_branch and p.active;
   if not found or v_stock<v_qty then raise exception 'insufficient_stock' using errcode='22023'; end if;
   if v_unit in ('un','caixa','pacote','saco','rolo','par','conjunto') and v_qty<>trunc(v_qty) then
    raise exception 'integer_quantity_required' using errcode='22023'; end if;
   v_subtotal:=v_subtotal+round(v_price*v_qty)::bigint;
  end loop;
  if v_discount>=v_subtotal then raise exception 'discount_exceeds_sale' using errcode='22023'; end if;
  v_total:=v_subtotal-v_discount;
  select coalesce(sum(d.balance_cents),0) into v_outstanding from public.pronto_debts d
   where d.business_id=v_business and d.customer_id=v_customer and d.status='open';
  if v_outstanding+v_total>v_cust.credit_limit_cents then raise exception 'debt_limit' using errcode='22023'; end if;

  v_sale:=pg_catalog.gen_random_uuid();
  -- guard_sale_discount trigger still blocks cashier discounts on this insert.
  insert into public.pronto_sales(id,business_id,branch_id,seller_id,session_id,customer_id,
   customer_name_snapshot,customer_phone_snapshot,subtotal_cents,discount_cents,total_cents,method,idempotency_key,request_hash)
   values(v_sale,v_business,v_branch,v_actor,v_cash,v_customer,v_cust.name,v_cust.phone,
    v_subtotal,v_discount,v_total,'credit',v_key,v_hash);
  for v_line in select el as item from pg_catalog.jsonb_array_elements(v_items) el
  loop
   v_product:=(v_line.item->>'product_id')::uuid;
   v_qty:=(v_line.item->>'quantity')::numeric;
   select p.price_cents,p.name into v_price,v_pname from public.pronto_products p where p.id=v_product;
   insert into public.pronto_sale_items(business_id,sale_id,product_id,qty,unit_price_cents,line_total_cents,snapshot_name)
    values(v_business,v_sale,v_product,v_qty,v_price,round(v_price*v_qty)::bigint,v_pname);
   v_remaining:=v_qty;
   -- FEFO: earliest expiry first, expired lots never sold.
   for v_batch in select b.id,b.qty from public.pronto_batches b
    where b.business_id=v_business and b.product_id=v_product
      and b.qty>0 and (b.expires_on is null or b.expires_on>current_date)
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
   update public.pronto_products set stock=stock-v_qty,revision=revision+1 where id=v_product and stock>=v_qty;
   if not found then raise exception 'insufficient_stock' using errcode='22023'; end if;
  end loop;
  insert into public.pronto_debts(business_id,branch_id,sale_id,customer_id,original_cents,balance_cents,due_on)
   values(v_business,v_branch,v_sale,v_customer,v_total,v_total,v_due) returning id into v_debt;
  insert into public.pronto_debt_ledger(business_id,debt_id,kind,amount_cents,balance_after_cents,actor_id,reference_id)
   values(v_business,v_debt,'charge',v_total,v_total,v_actor,v_sale);
  v_result:=pg_catalog.jsonb_build_object('sale_id',v_sale,'debt_id',v_debt,'duplicate',false,
   'total_cents',v_total,'due_on',v_due);

 elsif p_action='debt_payment' then
  if v_role not in ('owner','manager','cashier') then raise exception 'collection_permission' using errcode='42501'; end if;
  v_key:=(p_data->>'idempotency_key')::uuid;
  v_debt:=(p_data->>'debt_id')::uuid;
  v_cash:=(p_data->>'session_id')::uuid;
  v_amount:=(p_data->>'amount_cents')::bigint;
  v_method:=p_data->>'method';
  v_reference:=nullif(pg_catalog.btrim(p_data->>'reference'),'');
  if v_key is null or v_debt is null or v_cash is null or v_amount is null or v_amount<=0
   or v_method is null or v_method not in ('cash','mpesa','emola','transfer')
   or length(coalesce(v_reference,''))>128
   or coalesce((p_data->>'manual_confirmed')::boolean,false) is not true then
   raise exception 'debt_payment' using errcode='22023'; end if;
  if v_method<>'cash' and v_reference is null then raise exception 'reference_required' using errcode='22023'; end if;
  v_hash:=pg_catalog.md5(p_data::text);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('debtpay:'||v_business::text||':'||v_key::text,0));
  select p.id,p.request_hash,p.balance_after_cents into v_prev from public.pronto_debt_payments p
   where p.business_id=v_business and p.idempotency_key=v_key;
  if found then
   if v_prev.request_hash<>v_hash then raise exception 'payment_conflict' using errcode='22023'; end if;
   return pg_catalog.jsonb_build_object('payment_id',v_prev.id,'balance_cents',v_prev.balance_after_cents,'duplicate',true);
  end if;
  select s.id into v_cash from public.pronto_cash_sessions s
   where s.id=v_cash and s.business_id=v_business and s.branch_id=v_branch
     and s.operator_id=v_actor and s.status='open' and s.blocked_at is null and s.close_requested_at is null for update;
  if not found then raise exception 'cash_not_open' using errcode='22023'; end if;
  select * into v_d from public.pronto_debts d where d.id=v_debt and d.business_id=v_business for update;
  if not found then raise exception 'debt_not_found' using errcode='22023'; end if;
  if v_d.status<>'open' then raise exception 'debt_closed' using errcode='22023'; end if;
  if v_amount>v_d.balance_cents then raise exception 'debt_amount' using errcode='22023'; end if;
  v_balance:=v_d.balance_cents-v_amount;
  insert into public.pronto_debt_payments(business_id,debt_id,operator_id,session_id,method,amount_cents,reference,
   idempotency_key,request_hash,balance_after_cents,manual_confirmed)
   values(v_business,v_debt,v_actor,v_cash,v_method,v_amount,v_reference,v_key,v_hash,v_balance,true)
   returning id into v_sale;
  update public.pronto_debts set balance_cents=v_balance,status=case when v_balance=0 then 'paid' else 'open' end
   where id=v_debt;
  insert into public.pronto_debt_ledger(business_id,debt_id,kind,amount_cents,balance_after_cents,actor_id,reference_id)
   values(v_business,v_debt,'payment',-v_amount,v_balance,v_actor,v_sale);
  v_result:=pg_catalog.jsonb_build_object('payment_id',v_sale,'debt_id',v_debt,'amount_cents',v_amount,
   'balance_cents',v_balance,'duplicate',false);

 elsif p_action='cash_close' then
  return pronto_private.cash_control('close',p_data);
 else
  raise exception 'unknown_shop_action' using errcode='22023';
 end if;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
  values(v_business,v_actor,'pos.'||p_action,v_result);
 return v_result;
end $function$;

-- Keep the private snapshot price path inaccessible to API roles.
revoke execute on function pronto_private.merchant_action_core(text,jsonb,jsonb) from public,anon,authenticated;
revoke execute on function public.pronto_restaurant_action(text,jsonb) from public,anon;
grant execute on function public.pronto_restaurant_action(text,jsonb) to authenticated;
