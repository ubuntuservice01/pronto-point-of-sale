-- Disposable full schema only. All data rolls back.
begin;
set local request.method='POST';
do $test$
declare own uuid:=gen_random_uuid(); cashier uuid:=gen_random_uuid();
 b uuid; f uuid; plan uuid; dish uuid; raw uuid; raw2 uuid; lot1 uuid; lot2 uuid; expired uuid;
 recipe uuid; recipe2 uuid; cash uuid; t uuid:=gen_random_uuid(); t2 uuid:=gen_random_uuid();
 i uuid:=gen_random_uuid(); i2 uuid:=gen_random_uuid(); sale uuid;
 lines jsonb; r jsonb; base jsonb; payment jsonb; quote jsonb; attempt jsonb;
begin
 insert into auth.users(id,email,is_anonymous) values(own,own||'@example.test',false),(cashier,cashier||'@example.test',false);
 insert into public.pronto_businesses(name,business_type) values('Ingredient fixture','restaurant') returning id into b;
 insert into public.pronto_branches(business_id,name) values(b,'Fixture') returning id into f;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Ingredient fixture '||own,0,2) returning id into plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values(b,plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values(b,own,'owner',null),(b,cashier,'cashier',array[f]);
 insert into public.pronto_products(business_id,branch_id,code,name,unit,allow_fractional,price_cents,stock)
 values(b,f,'DISH','Prepared dish','un',false,20000,0) returning id into dish;
 insert into public.pronto_products(business_id,branch_id,code,name,unit,allow_fractional,price_cents,stock)
 values(b,f,'RAW','Ingredient','kg',true,1000,2) returning id into raw;
 insert into public.pronto_products(business_id,branch_id,code,name,unit,allow_fractional,price_cents,stock)
 values(b,f,'OIL','Oil','l',true,1000,1) returning id into raw2;
 insert into public.pronto_batches(business_id,product_id,lot_number,qty,unit_cost_cents,expires_on)
 values(b,raw,'FEFO',0.25,1000,current_date+2) returning id into lot1;
 insert into public.pronto_batches(business_id,product_id,lot_number,qty,unit_cost_cents,expires_on)
 values(b,raw,'LATER',0.75,2000,current_date+5) returning id into lot2;
 insert into public.pronto_batches(business_id,product_id,lot_number,qty,unit_cost_cents,expires_on)
 values(b,raw,'EXPIRED',1,3000,current_date-1) returning id into expired;
 insert into public.pronto_batches(business_id,product_id,lot_number,qty,unit_cost_cents) values(b,raw2,'OIL',1,1000);
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',own::text,true);
 lines:=jsonb_build_array(jsonb_build_object('product_id',raw,'quantity','500','unit','g'),jsonb_build_object('product_id',raw2,'quantity','200','unit','ml'));
 r:=public.pronto_restaurant_recipe('save',b,f,dish,0,gen_random_uuid(),1,lines);
 recipe:=(r#>>'{recipe,id}')::uuid;
 reset role;
 -- Explicit test-only activation, not a public activation endpoint.
 if pronto_private.restaurant_active_recipe(b,f,dish) is not null then raise exception 'Recipe mode enabled by default'; end if;
 insert into pronto_private.restaurant_prepared_products(business_id,branch_id,product_id) values(b,f,dish);
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',cashier::text,true);
 cash:=(public.pronto_cash_control('open',jsonb_build_object('business_id',b,'branch_id',f,'device_id','Ingredient fixture','opening_cash_cents',0))->>'session_id')::uuid;
 perform public.pronto_restaurant_action('tab_open',jsonb_build_object('business_id',b,'branch_id',f,'operation_id',t,'customer_label','First table'));
 perform public.pronto_restaurant_action('tab_open',jsonb_build_object('business_id',b,'branch_id',f,'operation_id',t2,'customer_label','Second table'));
 attempt:=jsonb_build_object('business_id',b,'branch_id',f,'tab_id',t,'operation_id',i,'product_id',dish,'quantity','1','send_to_kitchen',false);
 perform public.pronto_restaurant_action('item_add',attempt);
 perform public.pronto_restaurant_action('item_add',attempt);
 perform public.pronto_restaurant_action('item_add',attempt||jsonb_build_object('tab_id',t2,'operation_id',i2));
 begin
  perform public.pronto_restaurant_action('item_add',attempt||jsonb_build_object('tab_id',t2,'operation_id',gen_random_uuid()));
  raise exception 'Oversubscribed ingredient accepted';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_ingredient_unavailable' then raise; end if; end;
 base:=jsonb_build_object('business_id',b,'branch_id',f,'session_id',cash,'idempotency_key',gen_random_uuid(),'discount_cents',0,
 'items',jsonb_build_array(jsonb_build_object('product_id',raw,'quantity','0.5')),
 'allocations',jsonb_build_array(jsonb_build_object('method','cash','amount_cents',500)),'cash_received_cents',500);
 begin
  perform public.pronto_merchant_action('sale_complete',base);
  set constraints restaurant_reserved_stock_after_movement immediate;
  raise exception 'Direct sale consumed reserved ingredient';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_stock_reserved' then raise; end if; end;
 reset role;
 if pronto_private.restaurant_ingredient_reserved(b,f,raw)<>1
 or (select count(*) from pronto_private.restaurant_ingredient_reservations where tab_item_id=i)<>2
 or (select stock from public.pronto_products where id=raw)<>2 then raise exception 'Reservation mismatch'; end if;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',own::text,true);
 r:=public.pronto_restaurant_recipe('save',b,f,dish,1,gen_random_uuid(),1,jsonb_set(lines,'{0,quantity}','"1000"'));
 recipe2:=(r#>>'{recipe,id}')::uuid;
 reset role;
 if recipe2=recipe or exists(select 1 from pronto_private.restaurant_ingredient_reservations where tab_item_id=i and recipe_id<>recipe) then
 raise exception 'Old reservation changed after recipe edit'; end if;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',cashier::text,true);
 perform public.pronto_restaurant_action('counter_deliver',jsonb_build_object('business_id',b,'branch_id',f,'tab_id',t,'item_id',i));
 quote:=public.pronto_restaurant_checkout(b,f,t,'quote');
 payment:=jsonb_build_object('business_id',b,'branch_id',f,'tab_id',t,'operation_id',gen_random_uuid(),
  'method','cash','cash_received_cents',20000,'expected_total_cents',20000,'session_id',cash,'quote_fingerprint',quote->>'fingerprint');
 r:=public.pronto_restaurant_action('tab_pay',payment);
 sale:=(r->>'sale_id')::uuid;
 if r->>'total_cents'<>'20000' or public.pronto_restaurant_action('tab_pay',payment)->>'duplicate'<>'true' then
 raise exception 'Payment or idempotency mismatch'; end if;
 set constraints restaurant_reserved_stock_after_movement immediate;
 reset role;
 if (select stock from public.pronto_products where id=dish)<>0
 or (select stock from public.pronto_products where id=raw)<>1.5
 or (select stock from public.pronto_products where id=raw2)<>0.8
 or (select qty from public.pronto_batches where id=lot1)<>0
 or (select qty from public.pronto_batches where id=lot2)<>0.5
 or (select qty from public.pronto_batches where id=expired)<>1
 or (select count(*) from pronto_private.restaurant_ingredient_consumptions where sale_id=sale)<>3
 or (select coalesce(sum(quantity),0) from pronto_private.restaurant_ingredient_consumptions where sale_id=sale and ingredient_id=raw)<>0.5
 or (select count(*) from public.pronto_sale_items where sale_id=sale and product_id=dish and qty=1 and line_total_cents=20000)<>1
 or exists(select 1 from public.pronto_stock_movements where business_id=b and reference_id=sale and product_id=dish)
 or pronto_private.restaurant_ingredient_reserved(b,f,raw)<>0.5 then
 raise exception 'FEFO, commercial line or ingredient reconciliation failed'; end if;
 set local role authenticated;
 perform public.pronto_restaurant_action('counter_cancel',jsonb_build_object('business_id',b,'branch_id',f,'tab_id',t2,'item_id',i2,'reason','Fixture cancellation'));
 reset role;
 if pronto_private.restaurant_ingredient_reserved(b,f,raw)<>0
 or (select stock from public.pronto_products where id=raw)<>1.5 then raise exception 'Cancellation changed physical stock'; end if;
 if has_function_privilege('authenticated','pronto_private.restaurant_reserve_ingredients(uuid,uuid,uuid,uuid)','EXECUTE')
 or has_function_privilege('authenticated','pronto_private.restaurant_consume_reserved_ingredients(uuid,uuid)','EXECUTE') then raise exception 'Private ingredient paths exposed'; end if;
end $test$;
rollback;
