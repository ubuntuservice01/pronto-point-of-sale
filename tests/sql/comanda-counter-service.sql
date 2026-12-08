begin;
do $test$
declare
 v_owner uuid:=gen_random_uuid(); v_attendant uuid:=gen_random_uuid(); v_cashier uuid:=gen_random_uuid();
 v_company uuid; v_plan uuid; v_branch uuid; v_other uuid; v_product uuid; v_session uuid;
 v_tab uuid:=gen_random_uuid(); v_a uuid:=gen_random_uuid(); v_b uuid:=gen_random_uuid();
 v_c uuid:=gen_random_uuid(); v_d uuid:=gen_random_uuid();
 v_scope jsonb; v_item jsonb; v_pay jsonb; v_result jsonb;
begin
 insert into auth.users(id,email,is_anonymous) values
  (v_owner,v_owner||'@example.test',false),(v_attendant,v_attendant||'@example.test',false),
  (v_cashier,v_cashier||'@example.test',false);
 insert into public.pronto_businesses(name,business_type) values('Comanda test','restaurant') returning id into v_company;
 insert into public.pronto_branches(business_id,name) values(v_company,'Balcão A') returning id into v_branch;
 insert into public.pronto_branches(business_id,name) values(v_company,'Balcão B') returning id into v_other;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Comanda '||v_owner,0,1) returning id into v_plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values(v_company,v_plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role) values(v_company,v_owner,'owner'),(v_company,v_cashier,'cashier');
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock)
 values(v_company,v_branch,'SUMO','Sumo',5000,10) returning id into v_product;
 insert into public.pronto_batches(business_id,product_id,lot_number,qty) values(v_company,v_product,'Test lot',10);

 set local role authenticated;
 perform set_config('request.jwt.claim.sub',v_owner::text,true);
 perform public.pronto_owner_assign_staff_with_branches(v_company,v_attendant,'Conta Comanda','comanda',array[v_branch]);
 perform set_config('request.jwt.claim.sub',v_attendant::text,true);
 if (select count(*) from public.pronto_memberships where user_id=v_attendant and business_id=v_company and active)<>1 then
  raise exception 'restaurant_staff_login_membership_hidden';
 end if;
 if exists(select 1 from public.pronto_memberships where user_id<>v_attendant) then
  raise exception 'restaurant_staff_other_memberships_visible';
 end if;
 if jsonb_array_length(public.pronto_comanda_branches(v_company))<>1 then raise exception 'comanda_branch_scope'; end if;
 begin
  perform public.pronto_restaurant_snapshot(v_company,v_other);
  raise exception 'outside_branch_read';
 exception when insufficient_privilege then
  if sqlerrm<>'restaurant_access_denied' then raise; end if;
 end;
 v_scope:=jsonb_build_object('business_id',v_company,'branch_id',v_branch,'tab_id',v_tab);
 perform public.pronto_restaurant_action('tab_open',v_scope||jsonb_build_object('operation_id',v_tab,'customer_label','Mesa 4'));
 v_item:=v_scope||jsonb_build_object('product_id',v_product,'quantity','1','send_to_kitchen',false);
 perform public.pronto_restaurant_action('item_add',v_item||jsonb_build_object('operation_id',v_a));
 perform public.pronto_restaurant_action('item_add',v_item||jsonb_build_object('operation_id',v_b));
 perform public.pronto_restaurant_action('item_add',v_item||jsonb_build_object('operation_id',v_c));
 perform public.pronto_restaurant_action('item_add',v_item||jsonb_build_object('operation_id',v_d));
 begin
  perform public.pronto_restaurant_action('counter_deliver',v_scope||jsonb_build_object('item_id',v_a));
  raise exception 'comanda_confirmed_own_delivery';
 exception when insufficient_privilege then
  if sqlerrm<>'restaurant_access_denied' then raise; end if;
 end;
 begin
  perform public.pronto_restaurant_action('tab_pay',v_scope||jsonb_build_object('operation_id',gen_random_uuid()));
  raise exception 'comanda_paid';
 exception when insufficient_privilege then
  if sqlerrm<>'restaurant_access_denied' then raise; end if;
 end;
 perform public.pronto_restaurant_action('counter_cancel',v_scope||jsonb_build_object('item_id',v_a,'reason','Cliente desistiu antes da entrega'));
 perform public.pronto_restaurant_action('bill_request',v_scope);
 begin
  perform public.pronto_restaurant_action('item_add',v_item||jsonb_build_object('operation_id',gen_random_uuid()));
  raise exception 'item_added_without_resuming';
 exception when invalid_parameter_value then
  if sqlerrm<>'restaurant_bill_pending' then raise; end if;
 end;
 v_result:=public.pronto_restaurant_snapshot(v_company,v_branch);
 if v_result#>>'{tabs,0,total_cents}' is not null or
  exists(select 1 from public.pronto_products where id=v_product) then raise exception 'comanda_financial_access'; end if;

 perform set_config('request.jwt.claim.sub',v_cashier::text,true);
 v_result:=public.pronto_restaurant_snapshot(v_company,v_branch);
 if v_result#>>'{tabs,0,bill_requested_at}' is null or
  (v_result#>>'{tabs,0,total_cents}')::bigint is distinct from 15000 or
  not exists(select 1 from jsonb_array_elements(v_result#>'{tabs,0,items}') i
   where i->>'id'=v_a::text and i->>'counter_status'='cancelled' and i->>'cancel_reason' is not null) then
  raise exception 'bill_or_cancel_not_visible';
 end if;
 v_session:=(public.pronto_cash_control('open',v_scope||jsonb_build_object(
  'device_id','Caixa A','opening_cash_cents',0))->>'session_id')::uuid;
 v_pay:=v_scope||jsonb_build_object('operation_id',gen_random_uuid(),'method','cash',
  'cash_received_cents',5000,'expected_total_cents',5000,'session_id',v_session);
 begin
  perform public.pronto_restaurant_action('tab_pay',v_pay);
  raise exception 'charged_before_delivery';
 exception when invalid_parameter_value then
  if sqlerrm<>'restaurant_counter_pending' then raise; end if;
 end;
 perform public.pronto_restaurant_action('counter_deliver',v_scope||jsonb_build_object('item_id',v_b));
 perform public.pronto_restaurant_action('counter_deliver',v_scope||jsonb_build_object('item_id',v_c));
 perform public.pronto_restaurant_action('counter_deliver',v_scope||jsonb_build_object('item_id',v_d));

 perform set_config('request.jwt.claim.sub',v_attendant::text,true);
 perform public.pronto_restaurant_action('counter_cancel',v_scope||jsonb_build_object('item_id',v_b,'reason','Sumo voltou fechado'));
 perform public.pronto_restaurant_action('counter_cancel',v_scope||jsonb_build_object('item_id',v_c,'reason','Sumo foi aberto'));
 perform set_config('request.jwt.claim.sub',v_cashier::text,true);
 begin
  perform public.pronto_restaurant_action('counter_review',v_scope||jsonb_build_object('item_id',v_b,'resolution','returned'));
  raise exception 'cashier_approved_cancellation';
 exception when insufficient_privilege then
  if sqlerrm<>'restaurant_access_denied' then raise; end if;
 end;
 perform set_config('request.jwt.claim.sub',v_owner::text,true);
 if (select stock from public.pronto_products where id=v_product) is distinct from 10 then
  raise exception 'stock_moved_before_approval_or_sale';
 end if;
 perform public.pronto_restaurant_action('counter_review',v_scope||jsonb_build_object('item_id',v_b,'resolution','returned'));
 perform public.pronto_restaurant_action('counter_review',v_scope||jsonb_build_object('item_id',v_c,'resolution','loss'));
 perform public.pronto_restaurant_action('counter_review',v_scope||jsonb_build_object('item_id',v_c,'resolution','loss'));
 perform set_config('request.jwt.claim.sub',v_cashier::text,true);
 v_pay:=v_pay||jsonb_build_object('quote_fingerprint',public.pronto_restaurant_checkout((v_pay->>'business_id')::uuid,(v_pay->>'branch_id')::uuid,(v_pay->>'tab_id')::uuid,'quote')->>'fingerprint');
 v_result:=public.pronto_restaurant_action('tab_pay',v_pay);
 if (v_result->>'total_cents')::bigint is distinct from 5000 or
  (select stock from public.pronto_products where id=v_product) is distinct from 8 then
  raise exception 'sale_or_loss_stock_mismatch';
 end if;
 reset role;
 if (select count(*) from public.pronto_audit_events where business_id=v_company
  and event='restaurant.counter_review')<>2 then raise exception 'cancel_review_audit_missing'; end if;
end
$test$;
rollback;
