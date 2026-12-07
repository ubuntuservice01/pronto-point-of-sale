-- Phase 09: verify the actual bill, recover a committed payment without writing,
-- and return a minimal closure proof to the original authorised guest session.
-- All charging still uses the existing sale/stock/fiscal engine. No payment API
-- gateway, parallel balance, financial table or direct client table grant.

create function pronto_private.restaurant_checkout_quote(p_tab uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare t pronto_private.restaurant_tabs%rowtype; lines jsonb:='[]'; blockers jsonb:='[]';
 total bigint:=0; n bigint; fingerprint text; contents jsonb; products jsonb;
begin
 select * into t from pronto_private.restaurant_tabs where id=p_tab;
 if not found then raise exception 'restaurant_access_denied' using errcode='42501'; end if;
 if t.state='open' then
  lines:=pronto_private.restaurant_tab_charge_lines(t.id);
  select coalesce(sum((v->>'line_total_cents')::bigint),0) into total from jsonb_array_elements(lines) v;
  if total<=0 or jsonb_array_length(lines)=0 then
   blockers:=blockers||jsonb_build_array(jsonb_build_object('code','restaurant_empty','count',1));
  end if;
  select count(*) into n from pronto_private.restaurant_tab_items
   where tab_id=t.id and kitchen_status in ('queued','preparing');
  if n>0 then blockers:=blockers||jsonb_build_array(jsonb_build_object('code','restaurant_kitchen_pending','count',n)); end if;
  select count(*) into n from pronto_private.restaurant_tab_items
   where tab_id=t.id and counter_status in ('pending','cancel_review');
  if n>0 then blockers:=blockers||jsonb_build_array(jsonb_build_object('code','restaurant_counter_pending','count',n)); end if;
  select count(*) into n from pronto_private.restaurant_guest_orders o where o.tab_id=t.id
   and o.business_id=t.business_id and o.branch_id=t.branch_id and o.status='pending'
   and pronto_private.restaurant_pending_order_state(o)->>'status'='pending';
  if n>0 then blockers:=blockers||jsonb_build_array(jsonb_build_object('code','restaurant_guest_orders_pending','count',n)); end if;
  -- Include physical line identities and delivery/review states, not only the
  -- sum: exchanging two equal-price articles also requires a new conference.
  select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'product_id',i.product_id,'quantity',i.quantity,
   'unit',i.unit,'counter_status',i.counter_status,'kitchen_status',i.kitchen_status,
   'delivered_at',i.delivered_at,'guest_order_id',i.guest_order_id,'guest_line_index',i.guest_line_index,
   'cancel_resolution',i.cancel_resolution) order by i.id),'[]') into contents
   from pronto_private.restaurant_tab_items i where i.tab_id=t.id;
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'active',p.active,'unit',p.unit,
   'allow_fractional',p.allow_fractional,'fiscal',pronto_private.restaurant_guest_order_fiscal_fingerprint(t.business_id,p.id))
   order by p.id),'[]') into products from public.pronto_products p
   where p.business_id=t.business_id and p.branch_id=t.branch_id and p.id in (
    select i.product_id from pronto_private.restaurant_tab_items i where i.tab_id=t.id
     and i.counter_status is distinct from 'cancelled' and i.kitchen_status is distinct from 'cancelled');
 elsif t.state='paid' then
  select a.total_cents into total from public.pronto_sales a
   where a.id=t.sale_id and a.business_id=t.business_id and a.branch_id=t.branch_id;
  if not found then raise exception 'restaurant_payment_unavailable' using errcode='22023'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('product_id',i.product_id,'quantity',i.qty,
   'unit_price_cents',i.unit_price_cents,'line_total_cents',i.line_total_cents,'snapshot_name',i.snapshot_name)
   order by i.id),'[]') into lines from public.pronto_sale_items i where i.sale_id=t.sale_id and i.business_id=t.business_id;
 end if;
 select coalesce(jsonb_agg(v||jsonb_build_object('quantity',v->>'quantity') order by ord),'[]') into lines
  from jsonb_array_elements(lines) with ordinality x(v,ord);
 fingerprint:=encode(extensions.digest(jsonb_build_object('tab_id',t.id,'state',t.state,
  'bill_requested_at',t.bill_requested_at,'closed_at',t.closed_at,'total',total,'lines',lines,
  'contents',contents,'products',products,'blockers',blockers)::text,'sha256'),'hex');
 return jsonb_build_object('tab_id',t.id,'state',t.state,'total_cents',total,'fingerprint',fingerprint,
  'items',lines,'blockers',blockers,'can_pay',t.state='open' and jsonb_array_length(blockers)=0,
  'quoted_at',clock_timestamp());
end $$;
revoke all on function pronto_private.restaurant_checkout_quote(uuid) from public,anon,authenticated;

create function pronto_private.restaurant_payment_result(p_tab uuid,p_operation uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('tab_id',t.id,'operation_id',t.payment_key,'sale_id',a.id,
  'total_cents',a.total_cents,'change_cents',case when t.payment_request->>'method'='cash'
   then (t.payment_request->>'cash')::bigint-a.total_cents else 0 end,
  'paid_at',t.closed_at,'method',t.payment_request->>'method','duplicate',true)
 from pronto_private.restaurant_tabs t join public.pronto_sales a
  on a.id=t.sale_id and a.business_id=t.business_id and a.branch_id=t.branch_id
 where t.id=p_tab and t.state='paid' and t.payment_key=p_operation
  and t.payment_request->>'actor'=auth.uid()::text
$$;
revoke all on function pronto_private.restaurant_payment_result(uuid,uuid) from public,anon,authenticated;

-- Preserve all conventional actions; strengthen only payment validation.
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
end $function$
;

create function public.pronto_restaurant_checkout(p_business uuid,p_branch uuid,p_tab uuid,
 p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t pronto_private.restaurant_tabs%rowtype; operation uuid; result jsonb; outcome text; charged jsonb;
begin
 perform pronto_private.restaurant_guest_require_post();
 perform pronto_private.restaurant_counter_role(p_business,p_branch);
 if coalesce(p_action,'') not in ('quote','lookup','pay') or jsonb_typeof(p_data) is distinct from 'object'
  or pg_column_size(p_data)>4096 then raise exception 'restaurant_invalid' using errcode='22023'; end if;
 if p_action<>'quote' then
  operation:=(p_data->>'operation_id')::uuid;
  if operation is null then raise exception 'restaurant_invalid' using errcode='22023'; end if;
 end if;
 if p_action='pay' then
  if coalesce(p_data->>'quote_fingerprint','') !~ '^[0-9a-f]{64}$' then
   raise exception 'restaurant_quote_required' using errcode='22023'; end if;
  -- The canonical action obtains tab/cash/product/fiscal locks and validates
  -- the fingerprint immediately before calling the single financial engine.
  charged:=public.pronto_restaurant_action('tab_pay',p_data||jsonb_build_object(
   'business_id',p_business,'branch_id',p_branch,'tab_id',p_tab));
  result:=pronto_private.restaurant_payment_result(p_tab,operation);
  if result is null then raise exception 'restaurant_payment_unavailable' using errcode='22023'; end if;
  return result||jsonb_build_object('duplicate',coalesce((charged->>'duplicate')::boolean,false));
 end if;
 -- A lookup waits for an in-flight update of this tab. It never repeats a sale.
 select * into t from pronto_private.restaurant_tabs where id=p_tab
  and business_id=p_business and branch_id=p_branch for share;
 if not found then raise exception 'restaurant_access_denied' using errcode='42501'; end if;
 if p_action='quote' then return pronto_private.restaurant_checkout_quote(t.id); end if;
 if t.state='paid' then
  if t.payment_key=operation and t.payment_request->>'actor'=auth.uid()::text then
   result:=pronto_private.restaurant_payment_result(t.id,operation);
   if result is null then raise exception 'restaurant_payment_unavailable' using errcode='22023'; end if;
   outcome:='paid';
  else outcome:='paid_elsewhere'; end if;
 elsif t.state='cancelled' then outcome:='closed';
 else
  if exists(select 1 from public.pronto_sales where business_id=p_business and idempotency_key=operation) then
   raise exception 'idempotency_conflict' using errcode='22023'; end if;
  outcome:='not_found';
 end if;
 return jsonb_build_object('tab_id',t.id,'state',t.state,'operation_id',operation,
  'status',outcome,'found',outcome='paid','result',result);
end $$;
revoke all on function public.pronto_restaurant_checkout(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_checkout(uuid,uuid,uuid,text,jsonb) to authenticated;
comment on function public.pronto_restaurant_checkout(uuid,uuid,uuid,text,jsonb) is
 'Phase 09 counter-only checkout. POST quote/lookup/pay, composed-bill SHA-256 proof, read-only key/actor recovery, canonical tab_pay financial engine. No autonomous guest or gateway payments.';

-- Minimal historical closure only for the credential of this original visit.
-- No sale id, balance, receipt, other participant or next occupation is exposed.
create or replace function pronto_private.restaurant_guest_state(p_session pronto_private.restaurant_guest_sessions)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('id',p_session.id,'reference',p_session.reference,
  'status',case
   when p_session.status not in ('pending','authorized') then p_session.status
   when not exists(select 1 from pronto_private.restaurant_table_qr q
    where q.table_id=p_session.table_id and q.slug=p_session.qr_slug and q.active) then 'revoked'
   when p_session.tab_id is not null and not exists(select 1 from pronto_private.restaurant_tabs t
    where t.id=p_session.tab_id and t.state='open') then 'closed'
   when p_session.expires_at<=now() then 'expired'
   else p_session.status end,
  'closure',(select jsonb_build_object('kind',t.state,'closed_at',t.closed_at)
   from pronto_private.restaurant_tabs t
   where p_session.status='closed' and p_session.last_decision='tab_closed'
    and p_session.credential_rotated and t.id=p_session.tab_id and t.business_id=p_session.business_id
    and t.branch_id=p_session.branch_id and t.table_id=p_session.table_id
    and t.closed_at is not null and p_session.expires_at>t.closed_at
    and (t.state='cancelled' or (t.state='paid' and t.payment_key is not null
     and exists(select 1 from public.pronto_sales a where a.id=t.sale_id
      and a.business_id=t.business_id and a.branch_id=t.branch_id)))),
  'expires_at',p_session.expires_at,'credential_rotated',p_session.credential_rotated,
  'can_claim',p_session.status='authorized' and not p_session.credential_rotated
   and p_session.expires_at>now()
   and pronto_private.restaurant_premium_state(p_session.business_id,p_session.branch_id)='active'
   and exists(select 1 from pronto_private.restaurant_table_qr q where q.table_id=p_session.table_id
    and q.slug=p_session.qr_slug and q.active)
   and exists(select 1 from pronto_private.restaurant_tabs t where t.id=p_session.tab_id
    and t.state='open' and t.bill_requested_at is null),
  'digital_enabled',p_session.status='authorized' and p_session.credential_rotated
   and p_session.expires_at>now()
   and pronto_private.restaurant_premium_state(p_session.business_id,p_session.branch_id)='active'
   and exists(select 1 from pronto_private.restaurant_table_qr q where q.table_id=p_session.table_id
    and q.slug=p_session.qr_slug and q.active)
   and exists(select 1 from pronto_private.restaurant_tabs t where t.id=p_session.tab_id
    and t.state='open' and t.bill_requested_at is null))
$$;
revoke all on function pronto_private.restaurant_guest_state(pronto_private.restaurant_guest_sessions) from public,anon,authenticated;

