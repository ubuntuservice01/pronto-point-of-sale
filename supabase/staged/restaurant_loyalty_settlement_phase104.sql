-- Candidate only. The financial-draft constraint from the preceding file remains in force.
-- No live financial reward can be enabled by this migration.
-- Reuse the canonical sale and fiscal motor; only positive-payable general discounts.
create function pronto_private.loyalty_financial_amount(p_kind text,p_subtotal bigint,p_minimum bigint,p_fixed bigint,p_bps integer)
returns bigint language plpgsql immutable set search_path to '' as $fn$
declare d bigint;
begin
 if p_subtotal is null or p_subtotal<=0 or p_minimum is null or p_minimum<0 or p_subtotal<p_minimum then
  raise exception 'loyalty_financial_minimum' using errcode='22023';
 end if;
 if p_kind='fixed_discount' and p_fixed between 1 and 100000000 and p_bps is null then d:=p_fixed;
 elsif p_kind='percent_discount' and p_bps between 1 and 10000 and p_fixed is null then
  d:=round(p_subtotal::numeric*p_bps/10000)::bigint;
 else raise exception 'loyalty_financial_unavailable' using errcode='22023'; end if;
 -- Zero-payment transactions are not supported by the existing financial engine.
 if d<=0 or d>=p_subtotal then raise exception 'loyalty_financial_discount_invalid' using errcode='22023'; end if;
 return d;
end $fn$;

create function pronto_private.loyalty_financial_quote(p_tab uuid,p_subtotal bigint)
returns jsonb language plpgsql stable set search_path to '' as $fn$
declare t pronto_private.restaurant_tabs%rowtype; h record; n integer; d bigint;
begin
 select * into t from pronto_private.restaurant_tabs where id=p_tab;
 if not found or t.state<>'open' then return null; end if;
 select count(*) into n from pronto_private.loyalty_redemptions a
 join pronto_private.loyalty_rewards w on w.id=a.reward_id
 where a.tab_id=t.id and a.business_id=t.business_id and a.status='reserved' and w.kind<>'benefit';
 if n=0 then return null; end if;
 if n<>1 then raise exception 'loyalty_financial_multiple' using errcode='22023'; end if;
 select a.id redemption_id,a.member_id,a.points_cost,a.expires_at,a.fulfilled_at,
  w.id reward_id,w.name,w.kind,w.enabled,w.starts_at,w.ends_at,w.branch_id,w.business_id,
  w.points_cost catalogue_points,w.min_spend_cents,w.discount_cents,w.discount_bps
 into h from pronto_private.loyalty_redemptions a join pronto_private.loyalty_rewards w on w.id=a.reward_id
 where a.tab_id=t.id and a.business_id=t.business_id and a.status='reserved' and w.kind<>'benefit';
 if auth.uid() is null or coalesce(pronto_private.restaurant_role(t.business_id,t.branch_id),'') not in ('owner','manager') then
  raise exception 'discount_permission' using errcode='42501'; end if;
 if h.business_id is distinct from t.business_id or h.branch_id is distinct from t.branch_id
  or h.kind not in ('fixed_discount','percent_discount') or not h.enabled
  or h.points_cost<>h.catalogue_points or h.expires_at<=now() or h.fulfilled_at is not null
  or h.starts_at>now() or h.ends_at is null or h.ends_at<=now()
  or pronto_private.restaurant_premium_state(t.business_id,t.branch_id) is distinct from 'active'
  or not exists(select 1 from pronto_private.loyalty_programs p where p.business_id=t.business_id and p.enabled)
  or not exists(select 1 from pronto_private.fiscal_issue_release r where r.business_id=t.business_id and r.enabled)
  or not exists(select 1 from public.pronto_fiscal_settings f where f.business_id=t.business_id and f.prices_include_vat
   and f.effective_from<=(now() at time zone 'Africa/Maputo')::date)
  or not exists(select 1 from pronto_private.loyalty_verified_sessions v
   join pronto_private.restaurant_guest_sessions g on g.id=v.session_id
   where v.business_id=t.business_id and v.member_id=h.member_id and g.tab_id=t.id and g.business_id=t.business_id
    and g.branch_id=t.branch_id and g.status='authorized' and g.credential_rotated and g.expires_at>now())
  or exists(select 1 from pronto_private.loyalty_verified_sessions v join pronto_private.restaurant_guest_sessions g on g.id=v.session_id
   where g.tab_id=t.id and v.business_id=t.business_id and v.member_id<>h.member_id)
 then raise exception 'loyalty_financial_unavailable' using errcode='22023'; end if;
 d:=pronto_private.loyalty_financial_amount(h.kind,p_subtotal,h.min_spend_cents,h.discount_cents,h.discount_bps);
 return jsonb_build_object('redemption_id',h.redemption_id,'reward_id',h.reward_id,'name',h.name,
  'kind',h.kind,'points_cost',h.points_cost,'expires_at',h.expires_at,'discount_cents',d);
end $fn$;

-- Caller already holds the tab lock; reservation uses the same tab -> member order.
create function pronto_private.loyalty_financial_lock(p_tab uuid)
returns void language plpgsql set search_path to '' as $fn$
declare b uuid; m uuid;
begin
 select business_id into b from pronto_private.restaurant_tabs where id=p_tab;
 for m in select distinct a.member_id from pronto_private.loyalty_redemptions a
  join pronto_private.loyalty_rewards w on w.id=a.reward_id
  where a.tab_id=p_tab and a.business_id=b and a.status='reserved' and w.kind<>'benefit' order by a.member_id
 loop
  perform 1 from pronto_private.loyalty_members where business_id=b and id=m for update;
 end loop;
 perform 1 from pronto_private.loyalty_rewards w
  where w.id in(select a.reward_id from pronto_private.loyalty_redemptions a where a.tab_id=p_tab and a.business_id=b and a.status='reserved')
   and w.kind<>'benefit' order by w.id for share;
 perform 1 from pronto_private.loyalty_redemptions a join pronto_private.loyalty_rewards w on w.id=a.reward_id
  where a.tab_id=p_tab and a.business_id=b and a.status='reserved' and w.kind<>'benefit' order by a.id for update of a;
 if found then
  perform 1 from pronto_private.loyalty_programs where business_id=b for share;
  perform 1 from pronto_private.fiscal_issue_release where business_id=b for share;
 end if;
end $fn$;

-- Verify financial and physical settlement before closing the tab; a failure aborts the sale.
create function pronto_private.loyalty_financial_assert_sale(p_business uuid,p_branch uuid,p_sale uuid,p_subtotal bigint,p_discount bigint)
returns void language plpgsql set search_path to '' as $fn$
declare s public.pronto_sales%rowtype; n bigint; g bigint; net bigint; vat bigint; bad bigint;
begin
 select * into s from public.pronto_sales where id=p_sale and business_id=p_business and branch_id=p_branch;
 if not found or s.status<>'completed' or s.subtotal_cents is distinct from p_subtotal
  or s.discount_cents is distinct from p_discount or s.total_cents is distinct from p_subtotal-p_discount
  or p_discount<=0 or s.fiscal_snapshot is null then raise exception 'loyalty_financial_sale_mismatch'; end if;
 select count(*),coalesce(sum(i.line_total_cents),0),coalesce(sum(i.net_amount_cents),0),
  coalesce(sum(i.vat_amount_cents),0),count(*) filter(where i.net_amount_cents is null or i.vat_amount_cents is null
   or i.fiscal_rate_bps is null or i.fiscal_treatment is null or i.net_amount_cents<0 or i.vat_amount_cents<0
   or i.net_amount_cents+i.vat_amount_cents>i.line_total_cents)
 into n,g,net,vat,bad from public.pronto_sale_items i where i.business_id=p_business and i.sale_id=p_sale;
 if n=0 or bad<>0 or g<>p_subtotal or net is distinct from s.net_subtotal_cents or vat is distinct from s.vat_amount_cents
  or net+vat<>s.total_cents then raise exception 'loyalty_financial_vat_mismatch'; end if;
 if (select coalesce(sum(a.amount_cents),0) from public.pronto_payment_allocations a
  where a.business_id=p_business and a.sale_id=p_sale)<>s.total_cents then raise exception 'loyalty_financial_payment_mismatch'; end if;
 if exists(with sold as(select product_id,sum(qty) qty from public.pronto_sale_items
  where business_id=p_business and sale_id=p_sale group by product_id),
  moved as(select product_id,-sum(qty_delta) qty from public.pronto_stock_movements
  where business_id=p_business and reference_id=p_sale and kind='sale' group by product_id)
  select 1 from sold full join moved using(product_id) where sold.qty is distinct from moved.qty)
 then raise exception 'loyalty_financial_stock_mismatch'; end if;
end $fn$;

create function pronto_private.loyalty_financial_consume(p_tab uuid,p_sale uuid,p_subtotal bigint,p_quote jsonb)
returns void language plpgsql set search_path to '' as $fn$
declare t pronto_private.restaurant_tabs%rowtype; h pronto_private.loyalty_redemptions%rowtype; discount bigint;
begin
 select * into t from pronto_private.restaurant_tabs where id=p_tab;
 if not found or t.state<>'open' or p_quote is null then raise exception 'loyalty_financial_unavailable'; end if;
 if pronto_private.loyalty_financial_quote(p_tab,p_subtotal) is distinct from p_quote then
  raise exception 'restaurant_quote_changed' using errcode='40001'; end if;
 discount:=(p_quote->>'discount_cents')::bigint;
 perform pronto_private.loyalty_financial_assert_sale(t.business_id,t.branch_id,p_sale,p_subtotal,discount);
 update pronto_private.loyalty_redemptions set status='consumed',sale_id=p_sale,completed_at=now(),fulfilled_at=now(),fulfilled_by=auth.uid()
 where id=(p_quote->>'redemption_id')::uuid and business_id=t.business_id and tab_id=t.id and status='reserved'
 returning * into h;
 if not found then raise exception 'loyalty_financial_reservation_changed' using errcode='40001'; end if;
 insert into pronto_private.loyalty_ledger(business_id,member_id,kind,points_delta,redemption_id,actor_id)
 values(h.business_id,h.member_id,'consume',-h.points_cost,h.id,auth.uid());
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(t.business_id,auth.uid(),'restaurant.loyalty_financial_settled',
  jsonb_build_object('tab_id',t.id,'sale_id',p_sale,'reward_id',h.reward_id,'redemption_id',h.id,
   'discount_cents',discount,'points_cost',h.points_cost));
end $fn$;

-- On the existing authorized accounting workflow, verify the FR posting against
-- the sale and ledger. No automatic issue or release, no new accounting entry.
create function pronto_private.loyalty_financial_assert_gl(p_business uuid,p_document uuid,p_entry uuid)
returns void language plpgsql set search_path to '' as $fn$
declare f public.pronto_issued_fiscal_documents%rowtype; s public.pronto_sales%rowtype;
 debit bigint; credit bigint; revenue bigint; tax bigint; settlement bigint; recv bigint;
begin
 select * into f from public.pronto_issued_fiscal_documents where business_id=p_business and id=p_document;
 if not found or f.document_type<>'FR' or not exists(select 1 from pronto_private.loyalty_redemptions h
  join pronto_private.loyalty_rewards w on w.id=h.reward_id where h.business_id=p_business and h.sale_id=f.related_sale_id
  and w.kind in ('fixed_discount','percent_discount') and h.status='consumed') then return; end if;
 select * into s from public.pronto_sales where business_id=p_business and id=f.related_sale_id;
 if not found or s.total_cents is distinct from f.total_cents or s.net_subtotal_cents is distinct from f.net_cents
  or s.vat_amount_cents is distinct from f.vat_cents then raise exception 'loyalty_financial_document_mismatch'; end if;
 select coalesce(sum(l.debit_cents),0),coalesce(sum(l.credit_cents),0),
  coalesce(sum(l.credit_cents-l.debit_cents) filter(where line_role='revenue'),0),
  coalesce(sum(l.credit_cents-l.debit_cents) filter(where line_role='vat'),0),
  coalesce(sum(l.debit_cents-l.credit_cents) filter(where line_role='settlement'),0),
  coalesce(sum(l.debit_cents-l.credit_cents) filter(where line_role='receivable'),0)
 into debit,credit,revenue,tax,settlement,recv from public.pronto_gl_lines l
 where l.business_id=p_business and l.entry_id=p_entry;
 if debit<>credit or debit<>2*f.total_cents or revenue<>f.net_cents or tax<>f.vat_cents
  or settlement<>f.total_cents or recv<>0 or not exists(select 1 from public.pronto_gl_entries e
   where e.id=p_entry and e.business_id=p_business and e.source_document_id=f.id and e.branch_id=f.branch_id
    and e.debit_cents=debit and e.credit_cents=credit)
 then raise exception 'loyalty_financial_gl_mismatch'; end if;
end $fn$;

revoke all on function pronto_private.loyalty_financial_amount(text,bigint,bigint,bigint,integer),
 pronto_private.loyalty_financial_quote(uuid,bigint),pronto_private.loyalty_financial_lock(uuid),
 pronto_private.loyalty_financial_assert_sale(uuid,uuid,uuid,bigint,bigint),
 pronto_private.loyalty_financial_consume(uuid,uuid,bigint,jsonb),pronto_private.loyalty_financial_assert_gl(uuid,uuid,uuid)
 from public,anon,authenticated;

CREATE OR REPLACE FUNCTION pronto_private.restaurant_checkout_quote(p_tab uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare t pronto_private.restaurant_tabs%rowtype; lines jsonb:='[]'; blockers jsonb:='[]';
 total bigint:=0; subtotal bigint:=0; discount bigint:=0; financial jsonb; n bigint; fingerprint text; contents jsonb; products jsonb;
begin
 select * into t from pronto_private.restaurant_tabs where id=p_tab;
 if not found then raise exception 'restaurant_access_denied' using errcode='42501'; end if;
 if t.state='open' then
  lines:=pronto_private.restaurant_tab_charge_lines(t.id);
  select coalesce(sum((v->>'line_total_cents')::bigint),0) into total from jsonb_array_elements(lines) v;
  subtotal:=total;
  financial:=pronto_private.loyalty_financial_quote(t.id,subtotal);
  discount:=coalesce((financial->>'discount_cents')::bigint,0);
  total:=subtotal-discount;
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
  select a.total_cents,a.subtotal_cents,a.discount_cents into total,subtotal,discount from public.pronto_sales a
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
  'contents',contents,'products',products,'blockers',blockers,'financial_reward',financial,'discount_cents',discount)::text,'sha256'),'hex');
 return jsonb_build_object('tab_id',t.id,'state',t.state,'total_cents',total,'fingerprint',fingerprint,
  'items',lines,'subtotal_cents',subtotal,'discount_cents',discount,'financial_reward',financial,'blockers',blockers,'can_pay',t.state='open' and jsonb_array_length(blockers)=0,
  'quoted_at',clock_timestamp());
end $function$;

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
 v_total bigint; v_subtotal bigint; v_financial jsonb; v_discount bigint:=0; v_items jsonb; v_sale jsonb; v_payment_data jsonb; v_result jsonb;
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
  perform pronto_private.loyalty_financial_lock(v_tab_id);
  if exists(select 1 from pronto_private.loyalty_redemptions h join pronto_private.loyalty_rewards w on w.id=h.reward_id
    where h.tab_id=v_tab_id and h.business_id=v_business and h.status='reserved' and w.kind<>'benefit')
    and not (p_data ? 'quote_fingerprint') then raise exception 'restaurant_quote_required' using errcode='22023'; end if;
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
  select sum((el->>'line_total_cents')::bigint) into v_subtotal from jsonb_array_elements(v_items) el;
  v_financial:=pronto_private.loyalty_financial_quote(v_tab_id,coalesce(v_subtotal,0));
  v_discount:=coalesce((v_financial->>'discount_cents')::bigint,0);
  v_total:=v_subtotal-v_discount;
  if v_total is null or v_total is distinct from (p_data->>'expected_total_cents')::bigint then
   raise exception 'restaurant_total_changed' using errcode='22023';
  end if;
  v_sale:=pronto_private.restaurant_complete_tab_sale(v_tab_id,jsonb_build_object(
   'business_id',v_business,'branch_id',v_branch,'session_id',p_data->'session_id',
   'idempotency_key',v_id,'discount_cents',v_discount,'items',v_items,
   'cash_received_cents',case when v_payment='cash' then v_cash else 0 end,
   'allocations',jsonb_build_array(jsonb_build_object('method',v_payment,'amount_cents',v_total,
    'reference',coalesce(p_data->>'reference','')))));
  if (v_sale->>'duplicate')::boolean is true then
   raise exception 'restaurant_conflict' using errcode='22023';
  end if;
  if v_financial is not null then
   perform pronto_private.loyalty_financial_consume(v_tab_id,(v_sale->>'sale_id')::uuid,v_subtotal,v_financial);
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

CREATE OR REPLACE FUNCTION public.pronto_restaurant_loyalty_reservation(p_business uuid, p_branch uuid, p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); role_name text; visit pronto_private.restaurant_tabs%rowtype;
 reward pronto_private.loyalty_rewards%rowtype; hold pronto_private.loyalty_redemptions%rowtype;
 member uuid; member_count integer; available bigint; reserved bigint; key uuid;
begin
 perform pronto_private.restaurant_guest_require_post();
 role_name:=pronto_private.restaurant_role(p_business,p_branch);
 if actor is null or coalesce(role_name,'') not in ('owner','manager','cashier')
  or (select business_type from public.pronto_businesses where id=p_business)<>'restaurant'
  or p_action not in ('reserve','release','lookup','fulfill')
  or jsonb_typeof(p_data) is distinct from 'object' or pg_column_size(p_data)>1024
 then raise exception 'loyalty_access_denied' using errcode='42501'; end if;
 if coalesce(p_data->>'request_key','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  then raise exception 'loyalty_reference_invalid' using errcode='22023'; end if;
 key:=(p_data->>'request_key')::uuid;
 -- Lookup may be performed after a lost HTTP response or disabled licence.
 select * into hold from pronto_private.loyalty_redemptions
  where business_id=p_business and request_key=key;
 if hold.id is not null and not exists(select 1
   from pronto_private.restaurant_tabs t where t.id=hold.tab_id
    and t.business_id=p_business and t.branch_id=p_branch) then
  raise exception 'loyalty_access_denied' using errcode='42501'; end if;
 if p_action='lookup' then
  return jsonb_build_object('matched',hold.id is not null,'status',hold.status,
   'redemption_id',hold.id,'points_cost',hold.points_cost,'expires_at',hold.expires_at,
   'fulfilled',hold.fulfilled_at is not null);
 end if;
 if p_action='fulfill' then
  if exists(select 1 from pronto_private.loyalty_rewards w where w.id=hold.reward_id and w.kind<>'benefit') then
   raise exception 'loyalty_financial_checkout_only' using errcode='42501'; end if;
  if hold.id is null or p_data->'confirmed' is distinct from 'true'::jsonb
   or p_data-array['request_key','confirmed']<>'{}'::jsonb then
    raise exception 'loyalty_fulfillment_invalid' using errcode='22023'; end if;
  perform 1 from pronto_private.loyalty_members where business_id=p_business
   and id=hold.member_id for update;
  select * into hold from pronto_private.loyalty_redemptions where id=hold.id for update;
  if hold.status='reserved' and hold.expires_at>now() and
   exists(select 1 from pronto_private.restaurant_tabs t where t.id=hold.tab_id
    and t.business_id=p_business and t.branch_id=p_branch and t.state='open') then
   if hold.fulfilled_at is null then
    update pronto_private.loyalty_redemptions set fulfilled_at=now(),
     fulfilled_by=actor where id=hold.id;
    insert into public.pronto_audit_events(business_id,actor_id,event,payload)
    values(p_business,actor,'restaurant.loyalty_benefit_delivered',
      jsonb_build_object('redemption_id',hold.id,'tab_id',hold.tab_id));
   end if;
   return jsonb_build_object('matched',true,'status','reserved','fulfilled',true);
  end if;
  raise exception 'loyalty_fulfillment_unavailable' using errcode='42501';
 end if;
 if p_action='release' then
  if hold.id is null then return jsonb_build_object('matched',false); end if;
  if not exists(select 1 from pronto_private.restaurant_tabs t
    where t.id=hold.tab_id and t.business_id=p_business and t.branch_id=p_branch)
   then raise exception 'loyalty_access_denied' using errcode='42501'; end if;
  -- Serialise balance-impacting reserve/release/checkout with member row.
  perform 1 from pronto_private.loyalty_members
   where id=hold.member_id and business_id=p_business for update;
  select * into hold from pronto_private.loyalty_redemptions where id=hold.id for update;
  if hold.status='reserved' then
   update pronto_private.loyalty_redemptions set status='released' where id=hold.id;
   insert into pronto_private.loyalty_ledger(business_id,member_id,kind,points_delta,redemption_id,actor_id)
    values(p_business,hold.member_id,'release',0,hold.id,actor)
    on conflict do nothing;
   insert into public.pronto_audit_events(business_id,actor_id,event,payload)
    values(p_business,actor,'restaurant.loyalty_reservation_released',
     jsonb_build_object('branch_id',p_branch,'redemption_id',hold.id));
   hold.status:='released';
  end if;
  return jsonb_build_object('matched',true,'redemption_id',hold.id,'status',hold.status);
 end if;
 -- Only a verified customer with an open tab can have a reward held.
 if pronto_private.restaurant_premium_state(p_business,p_branch)<>'active'
  or not exists(select 1 from pronto_private.loyalty_programs
   where business_id=p_business and enabled)
  or coalesce(p_data->>'reward_id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  or coalesce(p_data->>'tab_id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  or p_data-array['request_key','reward_id','tab_id']<>'{}'::jsonb then
  raise exception 'loyalty_reservation_invalid' using errcode='22023'; end if;
 select * into visit from pronto_private.restaurant_tabs
  where id=(p_data->>'tab_id')::uuid and business_id=p_business
   and branch_id=p_branch for update;
 if not found or visit.state<>'open' or visit.bill_requested_at is not null then
  raise exception 'loyalty_tab_not_open' using errcode='42501'; end if;
 select * into reward from pronto_private.loyalty_rewards
  where id=(p_data->>'reward_id')::uuid and business_id=p_business and enabled
   and (kind='benefit' or (kind in ('fixed_discount','percent_discount') and role_name in ('owner','manager')
    and branch_id=p_branch and exists(select 1 from pronto_private.fiscal_issue_release r where r.business_id=p_business and r.enabled)))
   and (branch_id is null or branch_id=p_branch)
   and starts_at<=now() and (ends_at is null or ends_at>now());
 if not found then raise exception 'loyalty_reward_unavailable' using errcode='42501'; end if;
 select count(distinct v.member_id),min(v.member_id::text)::uuid into member_count,member
 from pronto_private.loyalty_verified_sessions v
 join pronto_private.restaurant_guest_sessions s on s.id=v.session_id
 where v.business_id=p_business and s.business_id=p_business
  and s.branch_id=p_branch and s.tab_id=visit.id;
 if member_count<>1 or member is null then
  raise exception 'loyalty_unverified_visit' using errcode='42501'; end if;
 perform 1 from pronto_private.loyalty_members
  where id=member and business_id=p_business for update;
 -- Re-read after locks, so concurrent attempts with the same key are idempotent.
 select * into hold from pronto_private.loyalty_redemptions
  where business_id=p_business and request_key=key;
 if found then
  if hold.member_id<>member or hold.tab_id<>visit.id or hold.reward_id<>reward.id then
   raise exception 'loyalty_reservation_conflict' using errcode='40001'; end if;
  return jsonb_build_object('matched',true,'duplicate',true,'redemption_id',hold.id,'status',hold.status);
 end if;
 if reward.kind<>'benefit' and exists(select 1 from pronto_private.loyalty_redemptions h
  join pronto_private.loyalty_rewards w on w.id=h.reward_id where h.business_id=p_business and h.tab_id=visit.id
   and h.status='reserved' and w.kind<>'benefit') then raise exception 'loyalty_financial_multiple' using errcode='22023'; end if;
 perform pronto_private.loyalty_expire_member(p_business,member);
 select coalesce(sum(points_delta),0) into available
  from pronto_private.loyalty_ledger where business_id=p_business and member_id=member;
 select coalesce(sum(points_cost),0) into reserved from pronto_private.loyalty_redemptions
  where business_id=p_business and member_id=member
    and status='reserved' and expires_at>now();
 if available<0 or available-reserved<reward.points_cost then
  raise exception 'loyalty_insufficient_points' using errcode='22023'; end if;
 insert into pronto_private.loyalty_redemptions
  (business_id,member_id,reward_id,tab_id,request_key,expires_at,points_cost)
 values(p_business,member,reward.id,visit.id,key,now()+interval '15 minutes',reward.points_cost)
 returning * into hold;
 insert into pronto_private.loyalty_ledger
  (business_id,member_id,kind,points_delta,redemption_id,actor_id)
 values(p_business,member,'reserve',0,hold.id,actor);
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(p_business,actor,'restaurant.loyalty_reward_reserved',
  jsonb_build_object('branch_id',p_branch,'tab_id',visit.id,
   'reward_id',reward.id,'redemption_id',hold.id,'points_cost',hold.points_cost));
 return jsonb_build_object('matched',true,'duplicate',false,'status','reserved',
  'redemption_id',hold.id,'expires_at',hold.expires_at,
  'remaining_points',available-reserved-reward.points_cost);
end $function$;

CREATE OR REPLACE FUNCTION pronto_private.post_fiscal_gl(p_business uuid, p_document uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare f public.pronto_issued_fiscal_documents%rowtype; cfg public.pronto_gl_posting_config%rowtype; e uuid; orig uuid; revenue text; method text; account text; amount bigint; allocated bigint:=0; payment_row record; rows jsonb:='[]'; debit bigint; credit bigint; line jsonb; i int:=0;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'') not in ('owner','manager','finance','cashier') then raise exception 'gl_access_denied';end if;
 select * into f from public.pronto_issued_fiscal_documents where business_id=p_business and id=p_document for update;
 if not found or not coalesce(pronto_private.branch_allowed(p_business,f.branch_id),false) then raise exception 'gl_document_not_found';end if;
 select id into e from public.pronto_gl_entries where business_id=p_business and source_document_id=f.id;
 if found then perform pronto_private.loyalty_financial_assert_gl(p_business,p_document,e);return e;end if;
 select * into cfg from public.pronto_gl_posting_config where business_id=p_business and enabled;
 if not found then raise exception 'gl_config_not_enabled';end if;
 revenue:=cfg.revenue_code;
 if f.document_type in ('RC','NC','ND') then
  select id into orig from public.pronto_gl_entries where business_id=p_business and source_document_id=f.original_document_id;
  if not found then raise exception 'gl_original_not_posted';end if;
  if f.document_type in ('NC','ND') then
   select account_code into revenue from public.pronto_gl_lines where business_id=p_business and entry_id=orig and line_role='revenue' limit 1;
   if not found and f.net_cents>0 then raise exception 'gl_original_revenue_missing';end if;
  end if;
 end if;
 if f.document_type in ('FT','FR','ND') then
  if f.total_cents>0 then rows:=rows||pronto_private.gl_line('4.1.1','receivable',f.total_cents,0);end if;
  if f.net_cents>0 then rows:=rows||pronto_private.gl_line(revenue,'revenue',0,f.net_cents);end if;
  if f.vat_cents>0 then rows:=rows||pronto_private.gl_line('4.4.3.3.1','vat',0,f.vat_cents);end if;
 elsif f.document_type='NC' then
  if f.net_cents>0 then rows:=rows||pronto_private.gl_line(revenue,'revenue',f.net_cents,0);end if;
  if f.vat_cents>0 then rows:=rows||pronto_private.gl_line('4.4.3.3.1','vat',f.vat_cents,0);end if;
  if f.total_cents>0 then rows:=rows||pronto_private.gl_line('4.1.1','receivable',0,f.total_cents);end if;
 elsif f.document_type<>'RC' then raise exception 'gl_type_invalid';
 end if;
 if f.document_type in ('FR','RC') and f.total_cents>0 then
  method:=f.payment_snapshot->>'method';
  if method='mixed' and f.document_type='FR' then
   for payment_row in select a.method,sum(a.amount_cents)::bigint as amount from public.pronto_payment_allocations a where a.business_id=p_business and a.sale_id=f.related_sale_id group by a.method order by a.method loop
    account:=case payment_row.method when 'cash' then cfg.cash_code when 'transfer' then cfg.bank_code when 'mpesa' then cfg.mpesa_code when 'emola' then cfg.emola_code else null end;
    if account is null or payment_row.amount<=0 then raise exception 'gl_payment_method_invalid';end if;
    allocated:=allocated+payment_row.amount;
    rows:=rows||pronto_private.gl_line(account,'settlement',payment_row.amount,0);
   end loop;
   if allocated<>f.total_cents then raise exception 'gl_payment_allocations_mismatch';end if;
  else
   account:=case method when 'cash' then cfg.cash_code when 'transfer' then cfg.bank_code when 'mpesa' then cfg.mpesa_code when 'emola' then cfg.emola_code else null end;
   if account is null then raise exception 'gl_payment_method_invalid';end if;
   rows:=rows||pronto_private.gl_line(account,'settlement',f.total_cents,0);
  end if;
  rows:=rows||pronto_private.gl_line('4.1.1','receivable',0,f.total_cents);
 end if;
 select coalesce(sum((x->>'debit')::bigint),0),coalesce(sum((x->>'credit')::bigint),0) into debit,credit from jsonb_array_elements(rows) x;
 if debit<>credit then raise exception 'gl_unbalanced_entry';end if;
 insert into public.pronto_gl_entries(business_id,branch_id,source_document_id,entry_date,description,debit_cents,credit_cents,line_count,posted_by)
 values(p_business,f.branch_id,f.id,f.document_date,'Documento '||f.document_number,debit,credit,jsonb_array_length(rows),auth.uid()) returning id into e;
 for line in select value from jsonb_array_elements(rows) loop
  i:=i+1;
  insert into public.pronto_gl_lines(business_id,entry_id,line_no,account_code,line_role,debit_cents,credit_cents) values(p_business,e,i,line->>'code',line->>'role',(line->>'debit')::bigint,(line->>'credit')::bigint);
 end loop;
 perform pronto_private.loyalty_financial_assert_gl(p_business,p_document,e);
 insert into public.pronto_audit_events(business_id,actor_id,event,payload) values(p_business,auth.uid(),'record.gl.post',jsonb_build_object('entry_id',e,'document_id',f.id,'debit_cents',debit,'credit_cents',credit));
 return e;
end $function$;

-- Existing API grants remain unchanged by CREATE OR REPLACE; keep private access closed.
revoke execute on function pronto_private.restaurant_checkout_quote(uuid),pronto_private.post_fiscal_gl(uuid,uuid) from public,anon,authenticated;
