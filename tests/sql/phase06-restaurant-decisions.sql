-- Run after both Phase 06 migrations. All identities/data/effects are synthetic.
begin;
do $test$
declare
 owner_id uuid:=gen_random_uuid(); cashier_id uuid:=gen_random_uuid(); kitchen_id uuid:=gen_random_uuid();
 comanda_id uuid:=gen_random_uuid(); stock_id uuid:=gen_random_uuid(); foreign_owner uuid:=gen_random_uuid();
 company uuid; other_company uuid; branch_a uuid; branch_b uuid; foreign_branch uuid; plan uuid;
 table_a uuid:=gen_random_uuid(); table_b uuid:=gen_random_uuid(); foreign_table uuid:=gen_random_uuid();
 product uuid; fraction_product uuid; slug uuid; session_a uuid; session_b uuid; tab uuid;
 order_a uuid; order_b uuid; order_c uuid; order_d uuid; item_a uuid; item_bar uuid; partial_item uuid;
 key_a uuid:=gen_random_uuid(); key_b uuid:=gen_random_uuid(); key_c uuid:=gen_random_uuid();
 secret_a text:=repeat('a',64); secret_b text:=repeat('b',64);
 content jsonb; items jsonb; result jsonb; queue jsonb; revision integer; count_before bigint;
begin
 insert into auth.users(id,email,is_anonymous) values
  (owner_id,owner_id||'@example.test',false),(cashier_id,cashier_id||'@example.test',false),
  (kitchen_id,kitchen_id||'@example.test',false),(comanda_id,comanda_id||'@example.test',false),
  (stock_id,stock_id||'@example.test',false),(foreign_owner,foreign_owner||'@example.test',false);
 insert into public.pronto_businesses(name,business_type) values('Phase06 decision fixture A','restaurant') returning id into company;
 insert into public.pronto_businesses(name,business_type) values('Phase06 decision fixture B','restaurant') returning id into other_company;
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
  values(company,branch_a,'P06-D-A','Prato do dia',1000,20) returning id into product;
 insert into public.pronto_products(business_id,branch_id,code,name,unit,allow_fractional,price_cents,stock)
  values(company,branch_a,'P06-D-KG','Sumo ao peso','kg',true,333,10) returning id into fraction_product;
 insert into public.pronto_batches(business_id,product_id,lot_number,qty) values
  (company,product,'P06-D-LOT-A',20),(company,fraction_product,'P06-D-LOT-KG',10);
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
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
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
 result:=public.pronto_restaurant_guest_submit(slug,secret_a,gen_random_uuid(),revision,items,2900);
 order_a:=(result->>'id')::uuid;
 if result->>'status'<>'pending' or result->>'revision'<>'1' or result->'accepted_total_cents'<>'null'::jsonb
  or result#>>'{items,0,decision_status}'<>'pending' or result#>'{items,0,service_status}'<>'null'::jsonb then
  raise exception 'phase06_pending_dto'; end if;
 order_b:=(public.pronto_restaurant_guest_submit(slug,secret_b,gen_random_uuid(),revision,items,2900)->>'id')::uuid;
 begin
  perform public.pronto_restaurant_guest_order_decide(company,branch_a,order_a,1,key_a,array[0,1],'',true);
  raise exception 'phase06_anon_decision';
 exception when insufficient_privilege then null; end;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',kitchen_id::text,true);
 begin
  perform public.pronto_restaurant_guest_order_decide(company,branch_a,order_a,1,key_a,array[0,1],'',true);
  raise exception 'phase06_kitchen_decision';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',comanda_id::text,true);
 begin
  perform public.pronto_restaurant_guest_order_decide(company,branch_a,order_a,1,key_a,array[0,1],'',true);
  raise exception 'phase06_comanda_decision';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',stock_id::text,true);
 begin
  perform public.pronto_restaurant_guest_order_queue(company,branch_a);
  raise exception 'phase06_stock_queue';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',foreign_owner::text,true);
 begin
  perform public.pronto_restaurant_guest_order_lookup(other_company,foreign_branch,order_a,key_a);
  raise exception 'phase06_foreign_lookup';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 begin
  perform public.pronto_restaurant_guest_order_decide(company,branch_b,order_a,1,key_a,array[0,1],'',true);
  raise exception 'phase06_branch_decision';
 exception when insufficient_privilege then null; end;
 perform set_config('request.method','GET',true);
 begin
  perform public.pronto_restaurant_guest_order_decide(company,branch_a,order_a,1,key_a,array[0,1],'',true);
  raise exception 'phase06_get_decision';
 exception when invalid_parameter_value then
  if sqlerrm<>'restaurant_post_required' then raise; end if;
 end;
 perform set_config('request.method','POST',true);
 begin
  perform public.pronto_restaurant_guest_order_decide(company,branch_a,order_a,1,key_a,array[0,1],'',false);
  raise exception 'phase06_presence_missing';
 exception when invalid_parameter_value then null; end;
 begin
  perform public.pronto_restaurant_guest_order_decide(company,branch_a,order_a,1,key_a,array[0,0],'',true);
  raise exception 'phase06_duplicate_index';
 exception when invalid_parameter_value then null; end;
 begin
  perform public.pronto_restaurant_guest_order_decide(company,branch_a,order_a,1,key_a,array[0,2],'',true);
  raise exception 'phase06_bad_index';
 exception when invalid_parameter_value then null; end;
 begin
  perform public.pronto_restaurant_guest_order_decide(company,branch_a,order_a,1,key_a,array[0],'',true);
  raise exception 'phase06_partial_reason_missing';
 exception when invalid_parameter_value then null; end;
 reset role;
 update public.pronto_products set price_cents=1001 where id=product;
 set local role authenticated;
 begin
  perform public.pronto_restaurant_guest_order_decide(company,branch_a,order_a,1,key_a,array[0,1],'',true);
  raise exception 'phase06_price_reconfirmed';
 exception when serialization_failure then
  if sqlerrm<>'restaurant_order_reconfirmation_required' then raise; end if;
 end;
 reset role;
 update public.pronto_products set price_cents=1000,fiscal_treatment='standard',fiscal_rate_bps=1600 where id=product;
 set local role authenticated;
 begin
  perform public.pronto_restaurant_guest_order_decide(company,branch_a,order_a,1,key_a,array[0,1],'',true);
  raise exception 'phase06_fiscal_reconfirmed';
 exception when serialization_failure then
  if sqlerrm<>'restaurant_order_reconfirmation_required' then raise; end if;
 end;
 reset role;
 update public.pronto_products set fiscal_treatment=null,fiscal_rate_bps=null where id=product;
 if exists(select 1 from pronto_private.restaurant_tab_items where tab_id=tab) then raise exception 'phase06_failed_decision_created_items'; end if;
 update pronto_private.restaurant_entitlements set status='suspended' where business_id=company and branch_id=branch_a;
 set local role authenticated;
 begin
  perform public.pronto_restaurant_guest_order_decide(company,branch_a,order_a,1,key_a,array[0,1],'',true);
  raise exception 'phase06_premium_acceptance';
 exception when insufficient_privilege then null; end;
 reset role;
 update pronto_private.restaurant_entitlements set status='active' where business_id=company and branch_id=branch_a;
 update pronto_private.restaurant_tabs set bill_requested_at=now(),bill_requested_by=owner_id where id=tab;
 set local role authenticated;
 begin
  perform public.pronto_restaurant_guest_order_decide(company,branch_a,order_a,1,key_a,array[0,1],'',true);
  raise exception 'phase06_bill_requested_acceptance';
 exception when insufficient_privilege then null; end;
 reset role;
 update pronto_private.restaurant_tabs set bill_requested_at=null,bill_requested_by=null where id=tab;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 revision:=(public.pronto_restaurant_menu_save(company,branch_a,revision,'publish',
  jsonb_set(content,'{items,0,extras,0,price_cents}','200'::jsonb))->>'published_revision')::int;
 begin
  perform public.pronto_restaurant_guest_order_decide(company,branch_a,order_a,1,key_a,array[0,1],'',true);
  raise exception 'phase06_menu_change_without_reconfirmation';
 exception when serialization_failure then
  if sqlerrm<>'restaurant_order_reconfirmation_required' then raise; end if;
 end;
 revision:=(public.pronto_restaurant_menu_save(company,branch_a,revision,'publish',content)->>'published_revision')::int;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 set local role authenticated;
 result:=public.pronto_restaurant_guest_order_decide(company,branch_a,order_a,1,key_a,array[0,1],'',true);
 if result->>'status'<>'accepted' or result->>'revision'<>'2' or result->>'accepted_total_cents'<>'2900'
  or result->>'decision_key'<>key_a::text or result#>>'{items,0,service_status}'<>'queued'
  or result#>>'{items,1,service_status}'<>'queued' then raise exception 'phase06_accept_contract'; end if;
 item_a:=(result#>>'{items,0,tab_item_id}')::uuid; item_bar:=(result#>>'{items,1,tab_item_id}')::uuid;
 if item_a is null or item_bar is null or item_a=item_bar then raise exception 'phase06_linked_items'; end if;
 result:=public.pronto_restaurant_guest_order_decide(company,branch_a,order_a,1,key_a,array[1,0],null,true);
 if result->>'duplicate'<>'true' then raise exception 'phase06_decision_replay'; end if;
 result:=public.pronto_restaurant_guest_order_lookup(company,branch_a,order_a,key_a);
 if result->>'matched'<>'true' or result#>>'{order,status}'<>'accepted' then raise exception 'phase06_lost_response_lookup'; end if;
 begin
  perform public.pronto_restaurant_guest_order_decide(company,branch_a,order_a,1,key_a,array[0],'Alterado',true);
  raise exception 'phase06_key_payload_conflict';
 exception when serialization_failure then null; end;
 begin
  perform public.pronto_restaurant_guest_order_decide(company,branch_a,order_b,1,key_a,array[0,1],'',true);
  raise exception 'phase06_key_scope_conflict';
 exception when serialization_failure then null; end;
 begin
  perform public.pronto_restaurant_action('counter_deliver',jsonb_build_object('business_id',company,'branch_id',branch_a,'tab_id',tab,'item_id',item_a));
  raise exception 'phase06_early_legacy_delivery';
 exception when invalid_parameter_value then
  if sqlerrm<>'restaurant_delivery_not_ready' then raise; end if;
 end;
 begin
  perform public.pronto_restaurant_action('counter_cancel',jsonb_build_object('business_id',company,'branch_id',branch_a,'tab_id',tab,'item_id',item_a,'reason','Sem autorização'));
  raise exception 'phase06_cancel_route_bypass';
 exception when invalid_parameter_value then
  if sqlerrm<>'restaurant_cancel_requires_review' then raise; end if;
 end;
 reset role;
 if (select count(*) from pronto_private.restaurant_tab_items where tab_id=tab)<>2
  or (select count(*) from public.pronto_sales where business_id=company)<>0
  or (select stock from public.pronto_products where id=product)<>20
  or (select sum(qty) from public.pronto_batches where product_id=product)<>20 then
  raise exception 'phase06_acceptance_financial_effect'; end if;
 if exists(select 1 from public.pronto_audit_events where business_id=company and event='restaurant.guest_order_decided'
  and (payload::text like '%Cliente privado%' or payload::text like '%841234567%' or payload::text like '%Sem piri-piri%')) then
  raise exception 'phase06_audit_pii'; end if;
 update public.pronto_products set stock=3 where id=product;
 update public.pronto_batches set qty=3 where product_id=product;
 set local role authenticated;
 begin
  perform public.pronto_restaurant_guest_order_decide(company,branch_a,order_b,1,key_b,array[0],'Bar indisponível',true);
  raise exception 'phase06_committed_demand_ignored';
 exception when invalid_parameter_value then
  if sqlerrm<>'restaurant_order_unavailable' then raise; end if;
 end;
 reset role;
 update public.pronto_products set stock=20 where id=product;
 update public.pronto_batches set qty=20 where product_id=product;
 set local role authenticated;
 result:=public.pronto_restaurant_guest_order_decide(company,branch_a,order_b,1,key_b,array[0],'Bar indisponível',true);
 if result->>'status'<>'partially_accepted' or result->>'accepted_total_cents'<>'2400'
  or result#>>'{items,1,decision_status}'<>'rejected' or result#>'{items,1,service_status}'<>'null'::jsonb then
  raise exception 'phase06_partial_contract'; end if;
 partial_item:=(result#>>'{items,0,tab_item_id}')::uuid;
 perform set_config('request.jwt.claim.sub',comanda_id::text,true);
 begin
  perform public.pronto_restaurant_guest_item_deliver(company,branch_a,tab,item_a);
  raise exception 'phase06_comanda_early_delivery';
 exception when invalid_parameter_value then null; end;
 perform set_config('request.jwt.claim.sub',kitchen_id::text,true);
 queue:=public.pronto_kitchen_queue(company,branch_a,null,null);
 if jsonb_array_length(queue->'orders')<>2 or queue::text like '%'||item_bar::text||'%'
  or queue::text ~ 'phone|customer_name|price_cents|fiscal_snapshot'
  or queue#>>'{orders,0,source}'<>'qr' then raise exception 'phase06_kitchen_sector_privacy'; end if;
 begin
  perform public.pronto_kitchen_update(company,tab,item_bar,'preparing');
  raise exception 'phase06_kitchen_bar_mutation';
 exception when invalid_parameter_value then null; end;
 begin
  perform public.pronto_kitchen_update(company,tab,item_a,'ready');
  raise exception 'phase06_skip_preparing';
 exception when invalid_parameter_value then null; end;
 perform public.pronto_kitchen_update(company,tab,item_a,'preparing');
 perform public.pronto_kitchen_update(company,tab,item_a,'ready');
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 perform public.pronto_restaurant_action('kitchen_update',jsonb_build_object('business_id',company,'branch_id',branch_a,'tab_id',tab,'item_id',item_bar,'status','preparing'));
 perform public.pronto_restaurant_action('kitchen_update',jsonb_build_object('business_id',company,'branch_id',branch_a,'tab_id',tab,'item_id',item_bar,'status','ready'));
 perform set_config('request.jwt.claim.sub',comanda_id::text,true);
 result:=public.pronto_restaurant_guest_item_deliver(company,branch_a,tab,item_a);
 if result->>'status'<>'delivered' or result->>'delivered_at' is null then raise exception 'phase06_delivery'; end if;
 result:=public.pronto_restaurant_guest_item_deliver(company,branch_a,tab,item_a);
 if result->>'duplicate'<>'true' then raise exception 'phase06_delivery_replay'; end if;
 perform public.pronto_restaurant_guest_item_deliver(company,branch_a,tab,item_bar);
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform public.pronto_kitchen_cancel(company,branch_a,tab,partial_item,'Cliente desistiu antes da preparação');
 result:=public.pronto_restaurant_guest_order_lookup(company,branch_a,order_b,key_b);
 if result#>>'{order,status}'<>'partially_accepted' or result#>>'{order,accepted_total_cents}'<>'2400'
  or result#>>'{order,items,0,service_status}'<>'cancelled' then raise exception 'phase06_cancel_history'; end if;
 result:=public.pronto_restaurant_snapshot(company,branch_a);
 if result#>>'{tabs,0,total_cents}'<>'2900' then raise exception 'phase06_cancelled_item_charged'; end if;
 reset role;
 update pronto_private.restaurant_guest_orders set created_at=now()-interval '1 minute' where id=order_b;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 order_c:=(public.pronto_restaurant_guest_submit(slug,secret_b,gen_random_uuid(),revision,items,2900)->>'id')::uuid;
 result:=public.pronto_restaurant_guest_orders(slug,secret_a,null);
 if result#>>'{orders,0,status}'<>'accepted' or result::text ~ 'decision_key|decided_by|fiscal_snapshot|phone|tab_item_id'
  or result#>>'{orders,0,items,0,service_status}'<>'delivered'
  or result#>>'{orders,0,items,0,preparing_at}' is null
  or result#>>'{orders,0,items,0,ready_at}' is null then raise exception 'phase06_public_live_status'; end if;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 result:=public.pronto_restaurant_guest_order_decide(company,branch_a,order_c,1,key_c,'{}','Cliente cancelou o pedido',false);
 if result->>'status'<>'rejected' or result->>'accepted_total_cents'<>'0' then raise exception 'phase06_rejection'; end if;
 result:=public.pronto_restaurant_guest_order_queue(company,branch_a);
 if result->>'pending_count'<>'0' then raise exception 'phase06_decisions_leave_pending'; end if;
 reset role;
 update pronto_private.restaurant_guest_orders set created_at=now()-interval '2 minutes' where id=order_c;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 order_d:=(public.pronto_restaurant_guest_submit(slug,secret_b,gen_random_uuid(),revision,items,2900)->>'id')::uuid;
 perform public.pronto_restaurant_guest(slug,secret_b,'leave');
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 begin
  perform public.pronto_restaurant_guest_order_decide(company,branch_a,order_d,1,gen_random_uuid(),array[0,1],'',true);
  raise exception 'phase06_revoked_session_accepted';
 exception when insufficient_privilege then null; end;
 result:=public.pronto_restaurant_guest_order_lookup(company,branch_a,order_d,gen_random_uuid());
 if result#>>'{order,status}'<>'cancelled' or result#>'{order,accepted_total_cents}'<>'null'::jsonb
  or result#>>'{order,can_reject}'<>'false' then raise exception 'phase06_terminal_pending_dto'; end if;
 reset role;
 if (select count(*) from pronto_private.restaurant_tab_items where tab_id=tab)<>3
  or exists(select 1 from public.pronto_sales where business_id=company)
  or exists(select 1 from public.pronto_stock_movements where business_id=company)
  or (select stock from public.pronto_products where id=product)<>20 then
  raise exception 'phase06_decision_or_delivery_stock_effect'; end if;
 if (select count(*) from public.pronto_audit_events where business_id=company and event='restaurant.guest_item_service'
   and payload->>'item_id'=item_a::text and payload->>'counter_status'='delivered')<>1 then
  raise exception 'phase06_duplicate_delivery_audit'; end if;
 if has_function_privilege('anon','public.pronto_restaurant_guest_order_decide(uuid,uuid,uuid,integer,uuid,integer[],text,boolean)','EXECUTE')
  or has_function_privilege('authenticated','pronto_private.restaurant_guest_item_guard()','EXECUTE') then
  raise exception 'phase06_function_grants'; end if;
end $test$;
select 'phase06 scoped decisions, partial rejection, KDS sectors, delivery and no premature financial effects passed' as result;
rollback;

