begin;
do $test$
declare
 v_owner uuid:=gen_random_uuid(); v_cashier uuid:=gen_random_uuid();
 v_company uuid; v_plan uuid; v_branch uuid; v_other uuid; v_product uuid; v_session uuid; v_sale uuid;
 v_table uuid:=gen_random_uuid(); v_tab uuid:=gen_random_uuid(); v_item uuid:=gen_random_uuid(); v_pay uuid:=gen_random_uuid();
 v_scope jsonb; v_payload jsonb; v_result jsonb;
begin
 insert into auth.users(id,email,is_anonymous) values
  (v_owner,v_owner||'@example.test',false),(v_cashier,v_cashier||'@example.test',false);
 insert into public.pronto_businesses(name,business_type) values('Restaurant test','restaurant') returning id into v_company;
 insert into public.pronto_branches(business_id,name) values(v_company,'Balcão') returning id into v_branch;
 insert into public.pronto_branches(business_id,name) values(v_company,'Outro balcão') returning id into v_other;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Restaurant '||v_owner,0,1) returning id into v_plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values(v_company,v_plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values
  (v_company,v_owner,'owner',null),(v_company,v_cashier,'cashier',array[v_branch]);
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock)
 values(v_company,v_branch,'P','Peixe',20000,8) returning id into v_product;
 insert into public.pronto_batches(business_id,product_id,lot_number,qty)
 values(v_company,v_product,'LOT',8);
 v_scope:=jsonb_build_object('business_id',v_company,'branch_id',v_branch);

 set local role authenticated;
 perform set_config('request.jwt.claim.sub',v_owner::text,true);
 perform public.pronto_restaurant_action('table_create',v_scope||jsonb_build_object('operation_id',v_table,'name','Mesa 1'));
 perform set_config('request.jwt.claim.sub',v_cashier::text,true);
 perform public.pronto_restaurant_action('tab_open',v_scope||jsonb_build_object('operation_id',v_tab,'table_id',v_table));
 begin
  perform public.pronto_restaurant_action('tab_open',v_scope||jsonb_build_object('operation_id',gen_random_uuid(),'table_id',v_table));
  raise exception 'second_open_tab_for_table';
 exception when unique_violation then null;
 end;
 begin
  perform public.pronto_restaurant_snapshot(v_company,v_other);
  raise exception 'other_branch_snapshot';
 exception when insufficient_privilege then
  if sqlerrm<>'restaurant_access_denied' then raise; end if;
 end;

 v_payload:=v_scope||jsonb_build_object('tab_id',v_tab,'operation_id',v_item,
   'product_id',v_product,'quantity','2','send_to_kitchen',true,'kitchen_note','Sem piri-piri');
 perform public.pronto_restaurant_action('item_add',v_payload);
 perform public.pronto_restaurant_action('item_add',v_payload);
 v_result:=public.pronto_restaurant_snapshot(v_company,v_branch);
 if jsonb_array_length(v_result#>'{tabs,0,items}') is distinct from 1 or
  (v_result#>>'{tabs,0,total_cents}')::bigint is distinct from 40000 or
  v_result#>>'{tabs,0,items,0,kitchen_status}' is distinct from 'queued' or
  (select stock from public.pronto_products where id=v_product) is distinct from 8 then
  raise exception 'snapshot_stock_or_kitchen_state';
 end if;
 v_session:=(public.pronto_cash_control('open',v_scope||jsonb_build_object(
  'device_id','Caixa','opening_cash_cents',0))->>'session_id')::uuid;
 v_payload:=v_scope||jsonb_build_object('tab_id',v_tab,'operation_id',v_pay,'method','cash',
  'cash_received_cents',50000,'expected_total_cents',40000,'session_id',v_session);
 begin
  perform public.pronto_restaurant_action('tab_pay',v_payload);
  raise exception 'charged_while_cooking';
 exception when invalid_parameter_value then
  if sqlerrm<>'restaurant_kitchen_pending' then raise; end if;
 end;
 perform public.pronto_restaurant_action('kitchen_update',v_scope||jsonb_build_object(
  'tab_id',v_tab,'item_id',v_item,'status','preparing'));
 perform public.pronto_restaurant_action('kitchen_update',v_scope||jsonb_build_object(
  'tab_id',v_tab,'item_id',v_item,'status','ready'));
 v_payload:=v_payload||jsonb_build_object('quote_fingerprint',public.pronto_restaurant_checkout((v_payload->>'business_id')::uuid,(v_payload->>'branch_id')::uuid,v_tab,'quote')->>'fingerprint');
 begin
  perform public.pronto_restaurant_action('tab_pay',v_payload||jsonb_build_object('expected_total_cents',39000));
  raise exception 'accepted_stale_amount';
 exception when invalid_parameter_value then
  if sqlerrm<>'restaurant_total_changed' then raise; end if;
 end;
 v_result:=public.pronto_restaurant_action('tab_pay',v_payload);
 v_sale:=(v_result->>'sale_id')::uuid;
 if (v_result->>'change_cents')::bigint is distinct from 10000 or
  (public.pronto_restaurant_action('tab_pay',v_payload)->>'sale_id')::uuid is distinct from v_sale or
  (select stock from public.pronto_products where id=v_product) is distinct from 6 or
  (select count(*) from public.pronto_sales where session_id=v_session) is distinct from 1::bigint then
  raise exception 'payment_stock_or_duplicate';
 end if;
 v_result:=public.pronto_restaurant_snapshot(v_company,v_branch);
 if v_result#>>'{tables,0,occupied}' is distinct from 'false' or
  v_result#>>'{tabs,0,state}' is distinct from 'paid' then raise exception 'table_not_released'; end if;
end
$test$;
rollback;
