-- Synthetic full-schema rollback only. No real sales, money or fiscal issuance.
begin;
set local request.method='POST';
do $test$
declare own uuid:=gen_random_uuid(); cashier uuid:=gen_random_uuid(); cashier2 uuid:=gen_random_uuid();
 b uuid; f uuid; plan uuid; p uuid; cash uuid; cash2 uuid; cust uuid;
 s1 uuid; s2 uuid; s3 uuid; t uuid; item uuid:=gen_random_uuid();
 payment jsonb; base jsonb; x jsonb; quote jsonb; result jsonb; key1 uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,is_anonymous) values(own,own||'@example.test',false),
 (cashier,cashier||'@example.test',false),(cashier2,cashier2||'@example.test',false);
 insert into public.pronto_businesses(name,business_type) values('Payment security fixture','restaurant') returning id into b;
 insert into public.pronto_branches(business_id,name) values(b,'Fixture') returning id into f;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Payment security '||own,0,2) returning id into plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values(b,plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values
 (b,own,'owner',null),(b,cashier,'cashier',array[f]),(b,cashier2,'cashier',array[f]);
 insert into public.pronto_products(business_id,branch_id,code,name,unit,allow_fractional,price_cents,stock)
 values(b,f,'SEC-PAY','Synthetic product','kg',true,1000,20) returning id into p;
 insert into public.pronto_batches(business_id,product_id,lot_number,qty) values(b,p,'SEC-PAY',20);
 insert into public.pronto_customers(business_id,branch_id,name,phone,credit_limit_cents)
 values(b,f,'Synthetic original','+258841234561',100000) returning id into cust;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',cashier::text,true);
 cash:=(public.pronto_cash_control('open',jsonb_build_object('business_id',b,'branch_id',f,'device_id','Fixture cashier A','opening_cash_cents',0))->>'session_id')::uuid;
 base:=jsonb_build_object('business_id',b,'branch_id',f,'session_id',cash,'idempotency_key',key1,'discount_cents',0,
  'items',jsonb_build_array(jsonb_build_object('product_id',p,'quantity','1')),
  'allocations',jsonb_build_array(jsonb_build_object('method','cash','amount_cents',1000)),'cash_received_cents',1000);
 begin
  perform public.pronto_merchant_action('sale_complete',jsonb_set(base,'{items,0,quantity}','"1.0004"'));
  raise exception 'extra decimal silently rounded';
 exception when invalid_parameter_value then if sqlerrm<>'invalid_sale_item' then raise; end if; end;
 begin
  perform public.pronto_merchant_action('sale_complete',base||jsonb_build_object('discount_cents',100,
    'allocations',jsonb_build_array(jsonb_build_object('method','cash','amount_cents',900)),'cash_received_cents',900));
  raise exception 'cashier discount accepted';
 exception when insufficient_privilege then if sqlerrm<>'discount_permission' then raise; end if; end;
 begin
  perform public.pronto_merchant_action('sale_complete',base||jsonb_build_object(
   'allocations',jsonb_build_array(jsonb_build_object('method','mpesa','amount_cents',1000)),'cash_received_cents',1000));
  raise exception 'digital-only sale fabricated cash change';
 exception when invalid_parameter_value then if sqlerrm<>'payment_mismatch' then raise; end if; end;
 begin
  perform public.pronto_merchant_action('sale_complete',jsonb_set(base,'{allocations,0,amount_cents}','999'));
  raise exception 'underpayment accepted';
 exception when invalid_parameter_value then if sqlerrm<>'payment_mismatch' then raise; end if; end;
 result:=public.pronto_merchant_action('sale_complete',base);
 s1:=(result->>'sale_id')::uuid;
 if s1 is null or result->>'total_cents'<>'1000' then raise exception 'valid sale failed'; end if;
 if public.pronto_merchant_action('sale_complete',base)->>'duplicate'<>'true' then raise exception 'same actor retry failed'; end if;
 begin
  perform public.pronto_merchant_action('sale_complete',base||jsonb_build_object('customer_id',cust));
  raise exception 'retry attached customer to existing sale';
 exception when invalid_parameter_value then if sqlerrm<>'idempotency_conflict' then raise; end if; end;
 perform set_config('request.jwt.claim.sub',cashier2::text,true);
 begin
  perform public.pronto_merchant_action('sale_complete',base);
  raise exception 'different actor replay accepted';
 exception when invalid_parameter_value then if sqlerrm<>'idempotency_conflict' then raise; end if; end;
 perform set_config('request.jwt.claim.sub',cashier::text,true);
 x:=base||jsonb_build_object('idempotency_key',gen_random_uuid(),'customer_id',cust);
 s2:=(public.pronto_merchant_action('sale_complete',x)->>'sale_id')::uuid;
 reset role;
 update public.pronto_customers set name='Synthetic renamed' where id=cust;
 set local role authenticated;
 if public.pronto_merchant_action('sale_complete',x)->>'duplicate'<>'true' then raise exception 'customer replay failed'; end if;
 x:=(base-array['allocations','cash_received_cents'])||jsonb_build_object('idempotency_key',gen_random_uuid(),
  'customer_id',cust,'due_on',((now() at time zone 'Africa/Maputo')::date+10));
 begin
  perform public.pronto_merchant_action('credit_sale',jsonb_set(x,'{items,0,quantity}','"1.0004"'));
  raise exception 'credit quantity silently rounded';
 exception when invalid_parameter_value then if sqlerrm<>'invalid_sale_item' then raise; end if; end;
 -- Keep a real credit sale and test replay ownership in the same cash session.
 result:=public.pronto_merchant_action('credit_sale',x);
 s3:=(result->>'sale_id')::uuid;
 if s3 is null or public.pronto_merchant_action('credit_sale',x)->>'duplicate'<>'true' then raise exception 'credit replay failed'; end if;
 perform set_config('request.jwt.claim.sub',cashier2::text,true);
 begin
  perform public.pronto_merchant_action('credit_sale',x);
  raise exception 'different actor credit replay accepted';
 exception when invalid_parameter_value then if sqlerrm<>'idempotency_conflict' then raise; end if; end;
 perform set_config('request.jwt.claim.sub',cashier::text,true);
 t:=(public.pronto_restaurant_action('tab_open',jsonb_build_object('business_id',b,'branch_id',f,
  'operation_id',gen_random_uuid(),'customer_label','Synthetic tab'))->>'id')::uuid;
 perform public.pronto_restaurant_action('item_add',jsonb_build_object('business_id',b,'branch_id',f,'tab_id',t,
  'operation_id',item,'product_id',p,'quantity','1','send_to_kitchen',false));
 -- Existing stock 17; the first tab reserves 1, another reserves the remaining 16.
 declare
  other_tab uuid:=gen_random_uuid(); other_item uuid:=gen_random_uuid(); attempt jsonb;
 begin
  perform public.pronto_restaurant_action('tab_open',jsonb_build_object('business_id',b,'branch_id',f,
   'operation_id',other_tab,'customer_label','Second stock fixture'));
  attempt:=jsonb_build_object('business_id',b,'branch_id',f,'tab_id',other_tab,
   'operation_id',other_item,'product_id',p,'quantity','16','send_to_kitchen',false);
  perform public.pronto_restaurant_action('item_add',attempt);
  perform public.pronto_restaurant_action('item_add',attempt);
  begin
   perform public.pronto_restaurant_action('item_add',attempt||jsonb_build_object('operation_id',gen_random_uuid(),'quantity','1'));
   raise exception 'stock reservation exceeded';
  exception when invalid_parameter_value then if sqlerrm<>'restaurant_order_unavailable' then raise; end if; end;
  begin
   perform public.pronto_merchant_action('sale_complete',base||jsonb_build_object('idempotency_key',gen_random_uuid()));
   set constraints restaurant_reserved_stock_after_movement immediate;
   raise exception 'direct sale consumed reserved stock';
  exception when invalid_parameter_value then if sqlerrm<>'restaurant_stock_reserved' then raise; end if; end;
  perform public.pronto_restaurant_action('counter_cancel',jsonb_build_object('business_id',b,'branch_id',f,
   'tab_id',other_tab,'item_id',other_item,'reason','Fixture cancellation'));
  perform public.pronto_restaurant_action('item_add',attempt||jsonb_build_object('operation_id',gen_random_uuid(),'quantity','1'));
  -- Release the extra reservation too; verify cancellation without a physical stock movement.
  reset role;
  select id into other_item from pronto_private.restaurant_tab_items where tab_id=other_tab and counter_status='pending';
  set local role authenticated;
  perform public.pronto_restaurant_action('counter_cancel',jsonb_build_object('business_id',b,'branch_id',f,
   'tab_id',other_tab,'item_id',other_item,'reason','Fixture cancellation'));
  perform public.pronto_restaurant_action('tab_cancel',jsonb_build_object('business_id',b,'branch_id',f,'tab_id',other_tab));
 end;
 perform public.pronto_restaurant_action('counter_deliver',jsonb_build_object('business_id',b,'branch_id',f,'tab_id',t,'item_id',item));
 payment:=jsonb_build_object('business_id',b,'branch_id',f,'tab_id',t,'operation_id',gen_random_uuid(),
  'method','cash','cash_received_cents',1000,'expected_total_cents',1000,'session_id',cash);
 begin
  perform public.pronto_restaurant_action('tab_pay',payment);
  raise exception 'legacy direct payment bypassed quote';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_quote_required' then raise; end if; end;
 quote:=public.pronto_restaurant_checkout(b,f,t,'quote');
 payment:=payment||jsonb_build_object('quote_fingerprint',quote->>'fingerprint');
 begin
  perform public.pronto_restaurant_action('tab_pay',payment||'{"discount_cents":999}'::jsonb);
  raise exception 'unexpected discount field accepted';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_payment_invalid_fields' then raise; end if; end;
 result:=public.pronto_restaurant_action('tab_pay',payment);
 if result->>'total_cents'<>'1000' or public.pronto_restaurant_action('tab_pay',payment)->>'duplicate'<>'true'
 then raise exception 'canonical payment or retry failed'; end if;
 set constraints restaurant_reserved_stock_after_movement immediate;
 reset role;
 if (select count(*) from public.pronto_sales where business_id=b)<>4
 or (select customer_id from public.pronto_sales where id=s1) is not null
 or (select customer_name_snapshot from public.pronto_sales where id=s2) is distinct from 'Synthetic original'
 or (select stock from public.pronto_products where id=p)<>16
 or (select sum(qty_delta) from public.pronto_stock_movements where business_id=b and kind='sale')<>-4
 or (select count(*) from public.pronto_payment_allocations a join public.pronto_sales s on s.id=a.sale_id where s.business_id=b)<>3
 or (select count(*) from public.pronto_debts where sale_id=s3)<>1
 then raise exception 'financial or stock reconciliation failed'; end if;
 if has_function_privilege('authenticated','pronto_private.merchant_action_core(text,jsonb,jsonb)','EXECUTE')
 or has_function_privilege('anon','public.pronto_restaurant_action(text,jsonb)','EXECUTE')
 then raise exception 'private price path exposed'; end if;
end $test$;
rollback;
