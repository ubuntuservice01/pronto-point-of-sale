-- Run after all migrations. Isolated synthetic users/shops and all effects roll back.
-- This phase creates pending intent only: no tab line, stock reservation or sale.
begin;
do $test$
declare
 owner_id uuid:=gen_random_uuid(); cashier_id uuid:=gen_random_uuid(); kitchen_id uuid:=gen_random_uuid(); foreign_owner uuid:=gen_random_uuid();
 company uuid; other_company uuid; branch_a uuid; branch_b uuid; foreign_branch uuid; plan uuid;
 table_a uuid:=gen_random_uuid(); table_b uuid:=gen_random_uuid(); foreign_table uuid:=gen_random_uuid();
 product uuid; fraction_product uuid; foreign_product uuid; slug uuid; slug_b uuid; foreign_slug uuid;
 session_a uuid; session_b uuid; session_foreign uuid; tab uuid; original_order uuid;
 key_a uuid:=gen_random_uuid(); key_b uuid:=gen_random_uuid(); secret_a text:=repeat('a',64); secret_b text:=repeat('b',64);
 content jsonb; items jsonb; result jsonb; original jsonb; queue jsonb; altered jsonb; revision integer;
begin
 insert into auth.users(id,email,is_anonymous) values
  (owner_id,owner_id||'@example.test',false),(cashier_id,cashier_id||'@example.test',false),
  (kitchen_id,kitchen_id||'@example.test',false),(foreign_owner,foreign_owner||'@example.test',false);
 insert into public.pronto_businesses(name,business_type) values('Phase05 fixture A','restaurant') returning id into company;
 insert into public.pronto_businesses(name,business_type) values('Phase05 fixture B','restaurant') returning id into other_company;
 insert into public.pronto_branches(business_id,name) values(company,'Balcão A') returning id into branch_a;
 insert into public.pronto_branches(business_id,name) values(company,'Balcão B') returning id into branch_b;
 insert into public.pronto_branches(business_id,name) values(other_company,'Outra empresa') returning id into foreign_branch;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Phase05 '||owner_id,0,2) returning id into plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values
  (company,plan,now()+interval '1 day'),(other_company,plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values
  (company,owner_id,'owner',null),(company,cashier_id,'cashier',array[branch_a]),
  (company,kitchen_id,'kitchen',array[branch_a]),(other_company,foreign_owner,'owner',null);
 insert into pronto_private.restaurant_entitlements(business_id,branch_id,status,modality,starts_at,ends_at,revision,updated_by) values
  (company,branch_a,'active','commercial',now()-interval '1 minute',now()+interval '1 day',1,owner_id),
  (company,branch_b,'active','commercial',now()-interval '1 minute',now()+interval '1 day',1,owner_id),
  (other_company,foreign_branch,'active','commercial',now()-interval '1 minute',now()+interval '1 day',1,foreign_owner);
 insert into pronto_private.restaurant_tables(id,business_id,branch_id,name) values
  (table_a,company,branch_a,'Mesa A'),(table_b,company,branch_b,'Mesa B'),(foreign_table,other_company,foreign_branch,'Mesa C');
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock)
  values(company,branch_a,'P05-A','Prato do dia',1000,20) returning id into product;
 insert into public.pronto_products(business_id,branch_id,code,name,unit,allow_fractional,price_cents,stock)
  values(company,branch_a,'P05-KG','Artigo ao peso','kg',true,333,10) returning id into fraction_product;
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock)
  values(other_company,foreign_branch,'P05-F','Outro restaurante',200,10) returning id into foreign_product;
 insert into public.pronto_batches(business_id,product_id,lot_number,qty) values
  (company,product,'P05-LOT-A',20),(company,fraction_product,'P05-LOT-KG',10),(other_company,foreign_product,'P05-F',10);
 content:=jsonb_build_object('title','Ementa teste fase05','color','#183b32','video','','items',jsonb_build_array(
  jsonb_build_object('product_id',product,'category','Refeições','description','Real','ingredients','','allergens','',
   'minutes',15,'sector','kitchen','available',true,'video','','extras',jsonb_build_array(jsonb_build_object('name','Extra A','price_cents',100))),
  jsonb_build_object('product_id',fraction_product,'category','Ao peso','description','','ingredients','','allergens','',
   'minutes',5,'sector','bar','available',true,'video','','extras','[]'::jsonb)));
 perform set_config('request.method','POST',true);
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 revision:=(public.pronto_restaurant_menu_save(company,branch_a,0,'publish',content)->>'published_revision')::int;
 slug:=(public.pronto_restaurant_table_qr(company,branch_a,'ensure')#>>'{tables,0,slug}')::uuid;
 slug_b:=(public.pronto_restaurant_table_qr(company,branch_b,'ensure')#>>'{tables,0,slug}')::uuid;
 perform set_config('request.jwt.claim.sub',foreign_owner::text,true);
 foreign_slug:=(public.pronto_restaurant_table_qr(other_company,foreign_branch,'ensure')#>>'{tables,0,slug}')::uuid;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 session_a:=(public.pronto_restaurant_guest(slug,repeat('1',64),'request')->>'id')::uuid;
 session_b:=(public.pronto_restaurant_guest(slug,repeat('2',64),'request')->>'id')::uuid;
 session_foreign:=(public.pronto_restaurant_guest(foreign_slug,repeat('3',64),'request')->>'id')::uuid;
 begin
  perform public.pronto_restaurant_guest_catalog(slug,repeat('1',64));
  raise exception 'pending_guest_catalog';
 exception when insufficient_privilege then null; end;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 tab:=(public.pronto_restaurant_guest_decide(company,branch_a,session_a,'approve',1,true)->>'tab_id')::uuid;
 perform public.pronto_restaurant_guest_decide(company,branch_a,session_b,'approve',1,true);
 perform set_config('request.jwt.claim.sub',foreign_owner::text,true);
 perform public.pronto_restaurant_guest_decide(other_company,foreign_branch,session_foreign,'approve',1,true);
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 begin
  perform public.pronto_restaurant_guest_catalog(slug,repeat('1',64));
  raise exception 'unrotated_guest_catalog';
 exception when insufficient_privilege then null; end;
 perform public.pronto_restaurant_guest(slug,repeat('1',64),'claim',secret_a);
 perform public.pronto_restaurant_guest(slug,repeat('2',64),'claim',secret_b);
 perform public.pronto_restaurant_guest(foreign_slug,repeat('3',64),'claim',repeat('c',64));
 result:=public.pronto_restaurant_guest_catalog(slug,secret_a);
 if result->>'revision'<>revision::text or result->>'ordering_enabled'<>'true' or result->'identity'<>'null'::jsonb
  or jsonb_array_length(result->'items')<>2 or result#>>'{items,0,extras,0,index}'<>'0' then raise exception 'catalog_contract'; end if;
 if result::text ~ 'business_id|branch_id|stock|token_hash|phone' then raise exception 'catalog_scope_leak'; end if;
 items:=jsonb_build_array(jsonb_build_object('product_id',product,'quantity','2.000','note','Sem piri-piri',
   'extras',jsonb_build_array(jsonb_build_object('index',0,'quantity',2))),
  jsonb_build_object('product_id',fraction_product,'quantity','1.5','extras','[]'::jsonb,'note',''));
 begin
  perform public.pronto_restaurant_guest_submit(slug,secret_a,key_a,revision,items,2900);
  raise exception 'identity_not_required';
 exception when invalid_parameter_value then
  if sqlerrm<>'restaurant_identity_required' then raise; end if;
 end;
 begin
  perform public.pronto_restaurant_guest_identify(slug,secret_a,'Ana Teste','+258 84 123 4567','restaurant-guest-v1',false);
  raise exception 'notice_not_required';
 exception when invalid_parameter_value then null; end;
 begin
  perform public.pronto_restaurant_guest_identify(slug,secret_a,'Ana Teste','not-a-phone','restaurant-guest-v1',true);
  raise exception 'bad_phone';
 exception when invalid_parameter_value then null; end;
 perform set_config('request.method','GET',true);
 begin
  perform public.pronto_restaurant_guest_identify(slug,secret_a,'Ana Teste','+258841234567','restaurant-guest-v1',true);
  raise exception 'get_identity';
 exception when invalid_parameter_value then
  if sqlerrm<>'restaurant_post_required' then raise; end if;
 end;
 begin
  perform public.pronto_restaurant_guest_submit(slug,secret_a,key_a,revision,items,2900);
  raise exception 'get_order';
 exception when invalid_parameter_value then
  if sqlerrm<>'restaurant_post_required' then raise; end if;
 end;
 perform set_config('request.method','POST',true);
 result:=public.pronto_restaurant_guest_identify(slug,secret_a,' Ana Teste ','00258 (84) 123-4567','restaurant-guest-v1',true);
 if result->>'phone'<>'+258841234567' or result->>'name'<>'Ana Teste' or result->>'verified'<>'false' then
  raise exception 'declared_identity_normalization'; end if;
 if result<>public.pronto_restaurant_guest_identify(slug,secret_a,'Ana Teste','+258841234567','restaurant-guest-v1',true) then
  raise exception 'identity_retry_not_idempotent'; end if;
 begin
  perform public.pronto_restaurant_guest_identify(slug,secret_a,'Outra Ana','+258841234567','restaurant-guest-v1',true);
  raise exception 'identity_change_rate_limit';
 exception when raise_exception then
  if sqlerrm<>'restaurant_identity_rate_limited' then raise; end if;
 end;
 perform public.pronto_restaurant_guest_identify(slug,secret_b,'Bruno Teste','+258851234567','restaurant-guest-v1',true);
 if public.pronto_restaurant_guest_catalog(slug,secret_b)#>>'{identity,name}'<>'Bruno Teste' then raise exception 'profile_cross_device'; end if;
 begin
  perform public.pronto_restaurant_guest_catalog(slug_b,secret_a);
  raise exception 'credential_cross_table';
 exception when insufficient_privilege then null; end;
 begin
  perform public.pronto_restaurant_guest_submit(slug,secret_a,key_a,revision,items,1);
  raise exception 'client_price_trusted';
 exception when serialization_failure then
  if sqlerrm<>'restaurant_order_total_changed' then raise; end if;
 end;
 begin
  perform public.pronto_restaurant_guest_submit(slug,secret_a,key_a,revision,
   jsonb_set(items,'{0,price_cents}','1'),2900);
  raise exception 'unexpected_price_field';
 exception when invalid_parameter_value then null; end;
 begin
  perform public.pronto_restaurant_guest_submit(slug,secret_a,key_a,revision,
   jsonb_set(items,'{0,product_id}',to_jsonb(foreign_product)),2900);
  raise exception 'foreign_product';
 exception when invalid_parameter_value then null; end;
 begin
  perform public.pronto_restaurant_guest_submit(slug,secret_a,key_a,revision,
   jsonb_set(items,'{0,quantity}','"0.5"'),1100);
  raise exception 'fraction_for_indivisible_product';
 exception when invalid_parameter_value then null; end;
 begin
  perform public.pronto_restaurant_guest_submit(slug,secret_a,key_a,revision,
   jsonb_set(items,'{0,extras}','[{"index":0,"quantity":1},{"index":0,"quantity":1}]'),2900);
  raise exception 'duplicate_extra';
 exception when invalid_parameter_value then null; end;
 original:=public.pronto_restaurant_guest_submit(slug,secret_a,key_a,revision,items,2900);
 original_order:=(original->>'id')::uuid;
 if original->>'status'<>'pending' or original->>'total_cents'<>'2900' or original->>'actionable'<>'true'
  or original#>>'{items,0,unit_total_cents}'<>'1200' or original#>>'{items,0,line_total_cents}'<>'2400'
  or original#>>'{items,1,line_total_cents}'<>'500' or original#>>'{items,0,sector}'<>'kitchen'
  or original#>>'{items,1,unit}'<>'kg' then
  raise exception 'authoritative_order_snapshot_or_rounding'; end if;
 if original::text like '%fiscal_snapshot%' then raise exception 'guest_fiscal_config_leak'; end if;
 -- Lost-response lookup, normalized retry, changed-payload conflict and isolation.
 if public.pronto_restaurant_guest_orders(slug,secret_a,key_a)#>>'{orders,0,id}'<>original_order::text then raise exception 'lookup_key'; end if;
 result:=public.pronto_restaurant_guest_submit(slug,secret_a,key_a,revision,jsonb_set(items,'{0,quantity}','2'),2900);
 if result->>'id'<>original_order::text or result->>'duplicate'<>'true' then raise exception 'idempotency_canonical_quantity'; end if;
 begin
  perform public.pronto_restaurant_guest_submit(slug,secret_a,key_a,revision,jsonb_set(items,'{0,note}','"Outra nota"'),2900);
  raise exception 'idempotency_changed_payload';
 exception when serialization_failure then null; end;
 begin
  perform public.pronto_restaurant_guest_submit(slug,secret_a,key_a,revision,items,2901);
  raise exception 'idempotency_changed_quote';
 exception when serialization_failure then null; end;
 if jsonb_array_length(public.pronto_restaurant_guest_orders(slug,secret_b,key_a)->'orders')<>0
  or jsonb_array_length(public.pronto_restaurant_guest_orders(foreign_slug,repeat('c',64),key_a)->'orders')<>0 then
  raise exception 'cross_device_order_read'; end if;
 begin
  perform public.pronto_restaurant_guest_submit(slug,secret_a,key_b,revision,items,2900);
  raise exception 'order_cooldown';
 exception when raise_exception then
  if sqlerrm<>'restaurant_order_rate_limited' then raise; end if;
 end;
 begin
  perform count(*) from pronto_private.restaurant_guest_profiles;
  raise exception 'anon_direct_profiles';
 exception when insufficient_privilege then null; end;
 begin
  perform public.pronto_restaurant_guest_order_queue(company,branch_a);
  raise exception 'anon_counter_queue';
 exception when insufficient_privilege then null; end;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 queue:=public.pronto_restaurant_guest_order_queue(company,branch_a);
 if queue->>'pending_count'<>'1' or queue->>'visible_count'<>'1' or queue->>'truncated'<>'false'
  or queue#>>'{orders,0,phone_masked}'<>'•••• 4567' or queue::text like '%+258841234567%'
  or queue::text like '%fiscal_snapshot%'
  or queue#>>'{orders,0,verified}'<>'false' then raise exception 'counter_masked_queue'; end if;
 begin
  perform public.pronto_restaurant_guest_order_queue(company,branch_b);
  raise exception 'cross_branch_queue';
 exception when insufficient_privilege then null; end;
 begin
  perform count(*) from pronto_private.restaurant_guest_orders;
  raise exception 'staff_direct_orders';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',kitchen_id::text,true);
 begin
  perform public.pronto_restaurant_guest_order_queue(company,branch_a);
  raise exception 'kitchen_pending_intent';
 exception when insufficient_privilege then null; end;
 reset role;
 if (select count(*) from public.pronto_audit_events where business_id=company and event='restaurant.guest_identity_declared')<>2 then
  raise exception 'duplicate_identity_audit'; end if;
 if (select o.items#>'{0,fiscal_snapshot,product,rate_bps}' from pronto_private.restaurant_guest_orders o where id=original_order)
  is distinct from 'null'::jsonb then raise exception 'private_fiscal_snapshot_missing_or_invented'; end if;
 if exists(select 1 from pronto_private.restaurant_tab_items where tab_id=tab)
  or exists(select 1 from public.pronto_sales where business_id=company)
  or exists(select 1 from public.pronto_stock_movements where business_id=company)
  or (select stock from public.pronto_products where id=product)<>20
  or (select qty from public.pronto_batches where product_id=product)<>20 then raise exception 'pending_changed_finance_or_stock'; end if;
 if exists(select 1 from public.pronto_audit_events where business_id=company
  and (payload::text like '%Ana Teste%' or payload::text like '%258841234567%' or payload::text like '%Sem piri-piri%' or payload::text like '%'||secret_a||'%')) then
  raise exception 'audit_pii_or_credential_leak'; end if;

 -- Time passage for a further distinct request; quote/menu/stock are rechecked.
 update pronto_private.restaurant_guest_orders set created_at=now()-interval '31 seconds' where id=original_order;
 update public.pronto_products set price_cents=1100 where id=product;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 if public.pronto_restaurant_guest_catalog(slug,secret_a)#>>'{items,0,available}'<>'false' then raise exception 'changed_price_catalog'; end if;
 begin
  perform public.pronto_restaurant_guest_submit(slug,secret_a,key_b,revision,items,2900);
  raise exception 'changed_price_accepted';
 exception when serialization_failure then
  if sqlerrm<>'restaurant_order_price_changed' then raise; end if;
 end;
 if public.pronto_restaurant_guest_submit(slug,secret_a,key_a,revision,items,2900)->>'id'<>original_order::text then
  raise exception 'replay_mutated_snapshot'; end if;
 reset role;
 update public.pronto_products set price_cents=1000,stock=3 where id=product;
 altered:=jsonb_build_array(items->0,jsonb_set(items->0,'{note}','"Outra combinação"'));
 set local role anon;
 begin
  perform public.pronto_restaurant_guest_submit(slug,secret_a,key_b,revision,altered,4800);
  raise exception 'same_product_lines_stock_bypass';
 exception when invalid_parameter_value then
  if sqlerrm<>'restaurant_order_unavailable' then raise; end if;
 end;
 reset role;
 update public.pronto_products set stock=20 where id=product;
 update public.pronto_batches set expires_on=(now() at time zone 'Africa/Maputo')::date where product_id=product;
 set local role anon;
 if public.pronto_restaurant_guest_catalog(slug,secret_a)#>>'{items,0,available}'<>'false' then raise exception 'expired_stock_catalog'; end if;
 begin
  perform public.pronto_restaurant_guest_submit(slug,secret_a,key_b,revision,items,2900);
  raise exception 'expired_lot_accepted';
 exception when invalid_parameter_value then null; end;
 reset role;
 update public.pronto_batches set expires_on=null where product_id=product;
 update pronto_private.restaurant_tabs set bill_requested_at=now() where id=tab;
 set local role anon;
 if public.pronto_restaurant_guest_orders(slug,secret_a,key_a)#>>'{orders,0,invalid_reason}'<>'bill_requested' then raise exception 'bill_queue_state'; end if;
 begin
  perform public.pronto_restaurant_guest_submit(slug,secret_a,key_b,revision,items,2900);
  raise exception 'bill_pending_order';
 exception when insufficient_privilege then null; end;
 reset role;
 update pronto_private.restaurant_tabs set bill_requested_at=null where id=tab;
 update pronto_private.restaurant_entitlements set status='suspended' where business_id=company and branch_id=branch_a;
 set local role anon;
 if public.pronto_restaurant_guest_orders(slug,secret_a,key_a)#>>'{orders,0,invalid_reason}'<>'premium_inactive' then raise exception 'premium_queue_state'; end if;
 begin
  perform public.pronto_restaurant_guest_submit(slug,secret_a,key_b,revision,items,2900);
  raise exception 'premium_inactive_order';
 exception when insufficient_privilege then null; end;
 reset role;
 update pronto_private.restaurant_entitlements set status='active' where business_id=company and branch_id=branch_a;
 update public.pronto_branches set active=false where id=branch_a;
 set local role anon;
 if public.pronto_restaurant_guest_orders(slug,secret_a,key_a)#>>'{orders,0,invalid_reason}'<>'branch_unavailable'
  or public.pronto_restaurant_guest_orders(slug,secret_a,key_a)#>>'{orders,0,status}'<>'pending' then raise exception 'branch_reversible_state'; end if;
 begin
  perform public.pronto_restaurant_guest_submit(slug,secret_a,key_b,revision,items,2900);
  raise exception 'inactive_branch_order';
 exception when insufficient_privilege then null; end;
 reset role;
 update public.pronto_branches set active=true where id=branch_a;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform public.pronto_restaurant_menu_save(company,branch_a,revision,'publish',content);
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 begin
  perform public.pronto_restaurant_guest_submit(slug,secret_a,key_b,revision,items,2900);
  raise exception 'stale_publication';
 exception when serialization_failure then
  if sqlerrm<>'restaurant_order_menu_changed' then raise; end if;
 end;
 -- Session B may use the same UUID key; it never gains A's identity or order.
 result:=public.pronto_restaurant_guest_submit(slug,secret_b,key_a,revision+1,items,2900);
 if result->>'id'=original_order::text then raise exception 'idempotency_key_cross_session'; end if;
 reset role;
 if (select customer_name from pronto_private.restaurant_guest_orders where id=(result->>'id')::uuid)<>'Bruno Teste' then
  raise exception 'order_identity_snapshot_cross_session'; end if;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 perform public.pronto_restaurant_guest_decide(company,branch_a,session_a,'revoke',3,false,'Cliente saiu');
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 if public.pronto_restaurant_guest_orders(slug,secret_a,key_a)#>>'{orders,0,status}'<>'cancelled' then raise exception 'revoked_pending_still_live'; end if;
 if public.pronto_restaurant_guest_orders(slug,secret_a,key_a)#>>'{orders,0,items,0,note}'<>'' then
  raise exception 'recovery_note_leak'; end if;
 begin
  perform public.pronto_restaurant_guest_orders(slug,secret_a);
  raise exception 'revoked_history_listing';
 exception when insufficient_privilege then null; end;
 result:=public.pronto_restaurant_guest_submit(slug,secret_a,key_a,revision,items,2900);
 if result->>'id'<>original_order::text or result->>'status'<>'cancelled' or result->>'duplicate'<>'true' then
  raise exception 'revoked_replay_recreated'; end if;
 if result#>>'{items,0,note}'<>'' or result::text like '%Sem piri-piri%' then raise exception 'revoked_replay_note_leak'; end if;
 begin
  perform public.pronto_restaurant_guest_submit(slug,secret_a,key_b,revision+1,items,2900);
  raise exception 'revoked_new_order';
 exception when insufficient_privilege then null; end;
 begin
  perform public.pronto_restaurant_guest_identify(slug,secret_a,'Outra pessoa','+258841234567','restaurant-guest-v1',true);
  raise exception 'revoked_identity_write';
 exception when insufficient_privilege then null; end;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 queue:=public.pronto_restaurant_guest_order_queue(company,branch_a);
 if queue->>'pending_count'<>'1' or queue#>>'{orders,0,customer_name}'<>'Bruno Teste' then raise exception 'pending_priority_queue'; end if;
 perform public.pronto_restaurant_action('tab_cancel',jsonb_build_object('business_id',company,'branch_id',branch_a,'tab_id',tab));
 if public.pronto_restaurant_guest_order_queue(company,branch_a)->>'pending_count'<>'0' then raise exception 'closed_pending_immortal'; end if;
 reset role;
 if (select count(*) from pronto_private.restaurant_guest_orders where business_id=company)<>2
  or exists(select 1 from pronto_private.restaurant_tab_items where tab_id=tab)
  or exists(select 1 from public.pronto_sales where business_id=company)
  or exists(select 1 from public.pronto_stock_movements where business_id=company) then raise exception 'final_pending_side_effects'; end if;
 if has_table_privilege('anon','pronto_private.restaurant_guest_profiles','SELECT,INSERT,UPDATE,DELETE')
  or has_table_privilege('authenticated','pronto_private.restaurant_guest_orders','SELECT,INSERT,UPDATE,DELETE') then
  raise exception 'table_privilege_leak'; end if;
end
$test$;
select 'phase05 identity, cart, pending idempotency, isolation and zero financial effects passed' as result;
rollback;
