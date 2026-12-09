-- Phase 14 integrated full-schema regression derived from Phase 06 fixture.
-- Disposable CI only. All identities, sales and refunds are synthetic and rolled back.
begin;
do $test$
declare
 owner_id uuid:=gen_random_uuid(); cashier_id uuid:=gen_random_uuid(); kitchen_id uuid:=gen_random_uuid();
 comanda_id uuid:=gen_random_uuid(); stock_id uuid:=gen_random_uuid(); foreign_owner uuid:=gen_random_uuid();
 company uuid; other_company uuid; branch_a uuid; branch_b uuid; foreign_branch uuid; plan uuid;
 table_a uuid:=gen_random_uuid(); table_b uuid:=gen_random_uuid(); foreign_table uuid:=gen_random_uuid();
 product uuid; fraction_product uuid; slug uuid; session_a uuid; session_b uuid; tab uuid;
 order_a uuid; order_b uuid; order_c uuid; item_a uuid; item_bar uuid; partial_item uuid;
 key_a uuid:=gen_random_uuid(); key_b uuid:=gen_random_uuid(); key_c uuid:=gen_random_uuid();
 secret_a text:=repeat('a',64); secret_b text:=repeat('b',64);
 content jsonb; items jsonb; result jsonb; queue jsonb; revision integer; count_before bigint;
 sale uuid; cash uuid; legacy_line uuid:=gen_random_uuid(); pay_key uuid:=gen_random_uuid();
 payment jsonb; x jsonb; line_id uuid; refund_request jsonb; refund_a uuid; refund_b uuid;
 report jsonb; d date:=(now() at time zone 'Africa/Maputo')::date;
begin
 insert into auth.users(id,email,is_anonymous) values
  (owner_id,owner_id||'@example.test',false),(cashier_id,cashier_id||'@example.test',false),
  (kitchen_id,kitchen_id||'@example.test',false),(comanda_id,comanda_id||'@example.test',false),
  (stock_id,stock_id||'@example.test',false),(foreign_owner,foreign_owner||'@example.test',false);
 insert into public.pronto_businesses(name,business_type) values('Phase06 checkout fixture A','restaurant') returning id into company;
 insert into public.pronto_businesses(name,business_type) values('Phase06 checkout fixture B','restaurant') returning id into other_company;
 insert into public.pronto_branches(business_id,name) values(company,'Balcão A') returning id into branch_a;
 insert into public.pronto_branches(business_id,name) values(company,'Balcão B') returning id into branch_b;
 insert into public.pronto_branches(business_id,name) values(other_company,'Outra empresa') returning id into foreign_branch;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Phase06 '||owner_id,0,2) returning id into plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values
  (company,plan,now()+interval '1 day'),(other_company,plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values
  (company,owner_id,'owner',null),(company,cashier_id,'cashier',array[branch_a]),
  (company,kitchen_id,'kitchen',array[branch_a]),(company,comanda_id,'comanda',array[branch_a]),
  (company,stock_id,'stock',array[branch_a]),(other_company,foreign_owner,'owner',null);
 insert into pronto_private.restaurant_entitlements(business_id,branch_id,status,modality,starts_at,ends_at,revision,updated_by) values
  (company,branch_a,'active','commercial',now()-interval '1 minute',now()+interval '1 day',1,owner_id);
 insert into pronto_private.restaurant_tables(id,business_id,branch_id,name) values
  (table_a,company,branch_a,'Mesa A'),(table_b,company,branch_b,'Mesa B'),(foreign_table,other_company,foreign_branch,'Mesa C');
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock)
  values(company,branch_a,'P06-C-A','Prato do dia',1000,20) returning id into product;
 insert into public.pronto_products(business_id,branch_id,code,name,unit,allow_fractional,price_cents,stock)
  values(company,branch_a,'P06-C-KG','Sumo ao peso','kg',true,333,10) returning id into fraction_product;
 insert into public.pronto_batches(business_id,product_id,lot_number,qty) values
  (company,product,'P06-C-LOT-A',20),(company,fraction_product,'P06-C-LOT-KG',10);
 insert into public.pronto_fiscal_settings(business_id,tax_regime,prices_include_vat,effective_from,default_rate_bps,updated_by)
 values(company,'vat_registered',true,(now() at time zone 'Africa/Maputo')::date-1,1600,owner_id);
 content:=jsonb_build_object('title','Ementa teste fase06','color','#183b32','video','','items',jsonb_build_array(
  jsonb_build_object('product_id',product,'category','Refeições','description','Real','ingredients','','allergens','',
   'minutes',15,'sector','kitchen','available',true,'video','','extras',jsonb_build_array(jsonb_build_object('name','Extra queijo','price_cents',100))),
  jsonb_build_object('product_id',fraction_product,'category','Bar','description','','ingredients','','allergens','',
   'minutes',5,'sector','bar','available',true,'video','','extras','[]'::jsonb)));
 perform set_config('request.method','POST',true);
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 revision:=(public.pronto_restaurant_menu_save(company,branch_a,0,'publish',content)->>'published_revision')::int;
 slug:=(public.pronto_restaurant_table_qr(company,branch_a,'ensure')#>>'{tables,0,slug}')::uuid;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 session_a:=(public.pronto_restaurant_guest(slug,repeat('1',64),'request')->>'id')::uuid;
 session_b:=(public.pronto_restaurant_guest(slug,repeat('2',64),'request')->>'id')::uuid;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 tab:=(public.pronto_restaurant_guest_decide(company,branch_a,session_a,'approve',1,true)->>'tab_id')::uuid;
 perform public.pronto_restaurant_guest_decide(company,branch_a,session_b,'approve',1,true);
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 perform public.pronto_restaurant_guest(slug,repeat('1',64),'claim',secret_a);
 perform public.pronto_restaurant_guest(slug,repeat('2',64),'claim',secret_b);
 perform public.pronto_restaurant_guest_identify(slug,secret_a,'Cliente privado A','+258841234567','restaurant-guest-v1',true);
 perform public.pronto_restaurant_guest_identify(slug,secret_b,'Cliente privado B','+258841234568','restaurant-guest-v1',true);
 items:=jsonb_build_array(jsonb_build_object('product_id',product,'quantity','2','note','Sem piri-piri',
  'extras',jsonb_build_array(jsonb_build_object('index',0,'quantity',2))),
  jsonb_build_object('product_id',fraction_product,'quantity','1.5','extras','[]'::jsonb,'note','Pouco gelo'));

 -- Two variants of the same product, and two fractional lines whose separate
 -- rounding totals 1000 (aggregation at product price would incorrectly give 999).
 items:=jsonb_build_array(items->0,
  jsonb_build_object('product_id',product,'quantity','1','note','Outra variante',
   'extras',jsonb_build_array(jsonb_build_object('index',0,'quantity',1))),
  items->1,(items->1)||jsonb_build_object('note','Outra dose'));
 order_a:=(public.pronto_restaurant_guest_submit(slug,secret_a,gen_random_uuid(),revision,items,4500)->>'id')::uuid;
 order_b:=(public.pronto_restaurant_guest_submit(slug,secret_b,gen_random_uuid(),revision,
  jsonb_build_array(jsonb_set(items->0,'{quantity}','"1"'::jsonb)),1200)->>'id')::uuid;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 result:=public.pronto_restaurant_guest_order_decide(company,branch_a,order_a,1,key_a,array[0,1,2,3],'',true);
 queue:=public.pronto_restaurant_guest_order_decide(company,branch_a,order_b,1,key_b,array[0],'',true);
 partial_item:=(queue#>>'{items,0,tab_item_id}')::uuid;
 perform public.pronto_restaurant_action('item_add',jsonb_build_object('business_id',company,'branch_id',branch_a,
  'tab_id',tab,'operation_id',legacy_line,'product_id',product,'quantity','1','send_to_kitchen',false));
 perform public.pronto_restaurant_action('counter_deliver',jsonb_build_object('business_id',company,'branch_id',branch_a,
  'tab_id',tab,'item_id',legacy_line));
 cash:=(public.pronto_cash_control('open',jsonb_build_object('business_id',company,'branch_id',branch_a,
  'device_id','Phase06 checkout rollback','opening_cash_cents',0))->>'session_id')::uuid;
 payment:=jsonb_build_object('business_id',company,'branch_id',branch_a,'tab_id',tab,'operation_id',pay_key,
  'method','cash','cash_received_cents',7000,'expected_total_cents',6000,'session_id',cash);
 begin
  payment:=payment||jsonb_build_object('quote_fingerprint',public.pronto_restaurant_checkout(company,branch_a,tab,'quote')->>'fingerprint');
  perform public.pronto_restaurant_action('tab_pay',payment);
  raise exception 'phase06_paid_before_preparation';
 exception when invalid_parameter_value then
  if sqlerrm<>'restaurant_kitchen_pending' then raise; end if;
 end;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform public.pronto_kitchen_cancel(company,branch_a,tab,partial_item,'Cancelado antes de preparar');
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 for x in select value from jsonb_array_elements(result->'items') loop
  line_id:=(x->>'tab_item_id')::uuid;
  perform public.pronto_restaurant_action('kitchen_update',jsonb_build_object('business_id',company,'branch_id',branch_a,
   'tab_id',tab,'item_id',line_id,'status','preparing'));
  perform public.pronto_restaurant_action('kitchen_update',jsonb_build_object('business_id',company,'branch_id',branch_a,
   'tab_id',tab,'item_id',line_id,'status','ready'));
 end loop;
 begin
  payment:=payment||jsonb_build_object('quote_fingerprint',public.pronto_restaurant_checkout(company,branch_a,tab,'quote')->>'fingerprint');
  perform public.pronto_restaurant_action('tab_pay',payment);
  raise exception 'phase06_paid_before_delivery';
 exception when invalid_parameter_value then
  if sqlerrm<>'restaurant_counter_pending' then raise; end if;
 end;
 for x in select value from jsonb_array_elements(result->'items') loop
  perform public.pronto_restaurant_guest_item_deliver(company,branch_a,tab,(x->>'tab_item_id')::uuid);
 end loop;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 perform public.pronto_restaurant_guest_service(slug,secret_a,'request',jsonb_build_object('key',gen_random_uuid(),'kind','waiter'));
 perform public.pronto_restaurant_guest_service(slug,secret_b,'request',jsonb_build_object('key',gen_random_uuid(),'kind','bill','confirmed',true));
 reset role;
 if (select count(*) from pronto_private.restaurant_service_requests where tab_id=tab and kind in ('waiter','bill'))<>2 then
  raise exception 'phase14_service_requests_missing'; end if;
 if (select count(*) from public.pronto_sales where business_id=company)<>0
  or (select stock from public.pronto_products where id=product)<>20
  or (select stock from public.pronto_products where id=fraction_product)<>10 then
  raise exception 'phase06_finance_before_payment'; end if;
 update public.pronto_products set price_cents=1500,name='Nome posterior ao aceite' where id=product;
 update public.pronto_products set price_cents=999 where id=fraction_product;
 set local role authenticated;
 -- A role switch does not restore the JWT subject cleared by the QR guest.
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 queue:=public.pronto_restaurant_snapshot(company,branch_a);
 if queue#>>'{tabs,0,total_cents}'<>'6000' then raise exception 'phase06_accepted_snapshot_or_rounding_lost'; end if;
 perform set_config('request.jwt.claim.sub',comanda_id::text,true);
 queue:=public.pronto_restaurant_snapshot(company,branch_a);
 if queue#>'{tabs,0,total_cents}'<>'null'::jsonb or exists(
  select 1 from jsonb_array_elements(queue#>'{tabs,0,items}') i
  where i->'unit_total_cents'<>'null'::jsonb or i->'line_total_cents'<>'null'::jsonb) then
  raise exception 'phase06_comanda_financial_leak'; end if;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 begin
  perform pronto_private.merchant_action_core('sale_complete','{}'::jsonb,'[]'::jsonb);
  raise exception 'phase06_core_direct_authenticated';
 exception when insufficient_privilege then null; end;
 begin
  perform pronto_private.restaurant_complete_tab_sale(tab,payment);
  raise exception 'phase06_adapter_direct_authenticated';
 exception when insufficient_privilege then null; end;
 -- An untrusted public caller cannot turn arbitrary keys into trusted pricing.
 begin
  perform public.pronto_merchant_action('sale_complete',jsonb_build_object('business_id',company,'branch_id',branch_a,
   'session_id',cash,'idempotency_key',gen_random_uuid(),'discount_cents',0,'cash_received_cents',1,
   'items',jsonb_build_array(jsonb_build_object('product_id',product,'quantity',1,'unit_price_cents',1,'line_total_cents',1)),
   'p_restaurant_lines',jsonb_build_array(jsonb_build_object('product_id',product,'quantity',1,'unit_price_cents',1,'line_total_cents',1)),
   'allocations',jsonb_build_array(jsonb_build_object('method','cash','amount_cents',1))));
  raise exception 'phase06_public_price_injection';
 exception when invalid_parameter_value then
  if sqlerrm<>'payment_mismatch' then raise; end if;
 end;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 begin
  perform pronto_private.merchant_action_core('sale_complete','{}'::jsonb,'[]'::jsonb);
  raise exception 'phase06_core_direct_anon';
 exception when insufficient_privilege then null; end;
 reset role;
 update public.pronto_products set unit='l' where id=fraction_product;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 begin
  payment:=payment||jsonb_build_object('quote_fingerprint',public.pronto_restaurant_checkout(company,branch_a,tab,'quote')->>'fingerprint');
  perform public.pronto_restaurant_action('tab_pay',payment);
  raise exception 'phase06_changed_unit_charged';
 exception when serialization_failure then
  if sqlerrm<>'restaurant_product_changed' then raise; end if;
 end;
 reset role;
 update public.pronto_products set unit='kg' where id=fraction_product;
 update public.pronto_products set stock=2 where id=product;
 set local role authenticated;
 begin
  payment:=payment||jsonb_build_object('quote_fingerprint',public.pronto_restaurant_checkout(company,branch_a,tab,'quote')->>'fingerprint');
  perform public.pronto_restaurant_action('tab_pay',payment);
  raise exception 'phase06_variant_stock_not_aggregated';
 exception when invalid_parameter_value then
  if sqlerrm<>'insufficient_stock' then raise; end if;
 end;
 reset role;
 update public.pronto_products set stock=20 where id=product;
 update public.pronto_fiscal_settings set tax_regime='not_registered' where business_id=company;
 set local role authenticated;
 begin
  payment:=payment||jsonb_build_object('quote_fingerprint',public.pronto_restaurant_checkout(company,branch_a,tab,'quote')->>'fingerprint');
  perform public.pronto_restaurant_action('tab_pay',payment);
  raise exception 'phase06_changed_fiscal_charged';
 exception when serialization_failure then
  if sqlerrm<>'restaurant_fiscal_changed' then raise; end if;
 end;
 reset role;
 if exists(select 1 from public.pronto_sales where business_id=company)
  or exists(select 1 from public.pronto_stock_movements where business_id=company)
  or (select stock from public.pronto_products where id=product)<>20
  or (select stock from public.pronto_products where id=fraction_product)<>10 then
  raise exception 'phase06_failed_checkout_not_atomic'; end if;
 update public.pronto_fiscal_settings set tax_regime='vat_registered' where business_id=company;
 set local role authenticated;
 payment:=payment||jsonb_build_object('quote_fingerprint',public.pronto_restaurant_checkout(company,branch_a,tab,'quote')->>'fingerprint');
 result:=public.pronto_restaurant_action('tab_pay',payment);
 sale:=(result->>'sale_id')::uuid;
 if sale is null or result->>'total_cents'<>'6000' or result->>'change_cents'<>'1000' then
  raise exception 'phase06_payment_total'; end if;
 result:=public.pronto_restaurant_action('tab_pay',payment);
 if result->>'duplicate'<>'true' or result->>'sale_id'<>sale::text then raise exception 'phase06_payment_replay'; end if;
 begin
  perform public.pronto_restaurant_action('tab_pay',payment||jsonb_build_object('cash_received_cents',8000));
  raise exception 'phase06_payment_conflicting_replay';
 exception when invalid_parameter_value then null; end;
 reset role;
 if (select count(*) from public.pronto_sales where business_id=company)<>1
  or (select count(*) from public.pronto_sale_items where sale_id=sale)<>5
  or (select sum(qty) from public.pronto_sale_items where sale_id=sale and product_id=product)<>4
  or (select sum(qty) from public.pronto_sale_items where sale_id=sale and product_id=fraction_product)<>3
  or (select sum(line_total_cents) from public.pronto_sale_items where sale_id=sale)<>6000
  or (select stock from public.pronto_products where id=product)<>16
  or (select stock from public.pronto_products where id=fraction_product)<>7
  or (select sum(qty) from public.pronto_batches where product_id=product)<>16
  or (select sum(qty) from public.pronto_batches where product_id=fraction_product)<>7
  or (select sum(qty_delta) from public.pronto_stock_movements where reference_id=sale and product_id=product)<>-4
  or (select sum(qty_delta) from public.pronto_stock_movements where reference_id=sale and product_id=fraction_product)<>-3 then
  raise exception 'phase06_sale_or_physical_stock_mismatch'; end if;
 if (select count(*) from public.pronto_sale_items where sale_id=sale and product_id=product and unit_price_cents=1200 and snapshot_name like '%2 × Extra queijo%')<>1
  or (select count(*) from public.pronto_sale_items where sale_id=sale and product_id=product and unit_price_cents=1100)<>1
  or (select count(*) from public.pronto_sale_items where sale_id=sale and product_id=product and unit_price_cents=1500)<>1
  or (select count(*) from public.pronto_sale_items where sale_id=sale and product_id=fraction_product and unit_price_cents=333 and line_total_cents=500)<>2 then
  raise exception 'phase06_line_snapshots_lost'; end if;
 if (select subtotal_cents from public.pronto_sales where id=sale)<>6000
  or (select net_subtotal_cents from public.pronto_sales where id=sale)<>5172
  or (select vat_amount_cents from public.pronto_sales where id=sale)<>828
  or (select sum(net_amount_cents+vat_amount_cents) from public.pronto_sale_items where sale_id=sale)<>6000
  or (select sum(amount_cents) from public.pronto_payment_allocations where sale_id=sale)<>6000 then
  raise exception 'phase06_existing_fiscal_engine_totals'; end if;
 if exists(select 1 from pronto_private.restaurant_guest_sessions where tab_id=tab and status in ('pending','authorized'))
  or (select state from pronto_private.restaurant_tabs where id=tab)<>'paid' then
  raise exception 'phase06_paid_tab_sessions_survived'; end if;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 report:=public.pronto_restaurant_reports(company,branch_a,d,d);
 if (report#>>'{totals,paid_tabs}')::int is distinct from 1
 or (report#>>'{totals,gross_sales_cents}')::bigint is distinct from 6000
 or (report#>>'{totals,confirmed_returns_cents}')::bigint is distinct from 0
 or (report#>>'{qr_orders,accepted}')::int is distinct from 2
 or (report#>>'{kitchen,ready_lines}')::int is distinct from 4
 or (report#>>'{totals,with_table}')::int is distinct from 1
 or (report#>>'{costs,incomplete_cost_sales}')::int is distinct from 1
 or report#>'{costs,estimated_cost_cents}' is distinct from 'null'::jsonb then
  raise exception 'phase14_paid_report_mismatch: %',report; end if;
 queue:=public.pronto_return_snapshot(company,branch_a);
 if jsonb_array_length(queue#>'{sales,0,items}')<>2 or not exists(
  select 1 from jsonb_array_elements(queue#>'{sales,0,items}') i
  where i->>'product_id'=product::text and i->>'qty'='4.000' and i->>'variant_count'='3' and (i->>'returned_qty')::numeric=0) then
  raise exception 'phase06_return_snapshot_variants_not_grouped'; end if;
 refund_request:=jsonb_build_object('business_id',company,'branch_id',branch_a,'sale_id',sale,
  'session_id',cash,'idempotency_key',gen_random_uuid(),'method','cash','reason','Devolução parcial das variantes',
  'manually_confirmed',true,'items',jsonb_build_array(jsonb_build_object('product_id',product,'quantity',2,'resellable',false),
   jsonb_build_object('product_id',fraction_product,'quantity',1.5,'resellable',false)));
 result:=public.pronto_return_action('return_confirm',refund_request);
 refund_a:=(result->>'return_id')::uuid;
 if result->>'fully_returned'<>'false' or result->>'amount_cents'<>'3000' then raise exception 'phase06_variants_marked_fully_returned'; end if;
 result:=public.pronto_return_action('return_confirm',refund_request);
 if result->>'duplicate'<>'true' or result->>'return_id'<>refund_a::text then raise exception 'phase06_partial_return_retry'; end if;
 queue:=public.pronto_return_snapshot(company,branch_a);
 if not exists(select 1 from jsonb_array_elements(queue#>'{sales,0,items}') i
  where i->>'product_id'=product::text and (i->>'returned_qty')::numeric=2)
  or queue#>>'{sales,0,status}'<>'completed' then raise exception 'phase06_partial_return_snapshot'; end if;
 result:=public.pronto_return_action('return_confirm',refund_request||jsonb_build_object('idempotency_key',gen_random_uuid(),'reason','Devolução das variantes restantes'));
 refund_b:=(result->>'return_id')::uuid;
 if result->>'fully_returned'<>'true' or result->>'amount_cents'<>'3000' or refund_b=refund_a then
  raise exception 'phase06_remaining_return'; end if;
 reset role;
 if (select status from public.pronto_sales where id=sale)<>'refunded'
  or (select sum(amount_cents) from public.pronto_return_headers where sale_id=sale)<>6000
  or (select stock from public.pronto_products where id=product)<>16
  or (select stock from public.pronto_products where id=fraction_product)<>7 then
  raise exception 'phase06_return_value_or_physical_stock'; end if;
 if (select sum(net_amount_cents) from public.pronto_return_headers where sale_id=sale)<>5172
  or (select sum(vat_amount_cents) from public.pronto_return_headers where sale_id=sale)<>828 then
  raise exception 'phase06_return_fiscal_conservation'; end if;
 if (select count(*) from pronto_private.restaurant_service_requests where tab_id=tab and status='resolved')<>2 then
  raise exception 'phase14_service_requests_not_resolved'; end if;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 report:=public.pronto_restaurant_reports(company,branch_a,d,d);
 if (report#>>'{totals,paid_tabs}')::int is distinct from 1
 or (report#>>'{totals,gross_sales_cents}')::bigint is distinct from 6000
 or (report#>>'{totals,confirmed_returns_cents}')::bigint is distinct from 6000 then
  raise exception 'phase14_refunded_report_mismatch: %',report; end if;
 report:=public.pronto_restaurant_reports(company,branch_b,d,d);
 if (report#>>'{totals,paid_tabs}')::int is distinct from 0 or (report#>>'{totals,gross_sales_cents}')::bigint is distinct from 0 then
  raise exception 'phase14_branch_report_leak'; end if;
 reset role;
end $test$;
select 'phase14 QR, preparation, delivery, service requests, atomic checkout, VAT, stock, refunds and reports passed' as result;
rollback;

