begin;
do $test$
declare
 v_owner uuid:=gen_random_uuid(); v_cook uuid:=gen_random_uuid(); v_cashier uuid:=gen_random_uuid();
 v_business uuid; v_other uuid; v_plan uuid; v_a uuid; v_b uuid; v_c uuid; v_foreign uuid;
 v_product uuid; v_tab_a uuid; v_tab_b uuid; v_tab_c uuid; v_tab_foreign uuid;
 v_item_a uuid; v_item_c uuid; v_result jsonb; v_cursor jsonb;
begin
 insert into auth.users(id,email,is_anonymous) values
  (v_owner,v_owner||'@example.test',false),(v_cook,v_cook||'@example.test',false),
  (v_cashier,v_cashier||'@example.test',false);
 insert into public.pronto_businesses(name,business_type) values('Kitchen test','restaurant') returning id into v_business;
 insert into public.pronto_businesses(name,business_type) values('Other kitchen','restaurant') returning id into v_other;
 insert into public.pronto_branches(business_id,name) values(v_business,'Balcão A') returning id into v_a;
 insert into public.pronto_branches(business_id,name) values(v_business,'Balcão B') returning id into v_b;
 insert into public.pronto_branches(business_id,name) values(v_business,'Balcão C') returning id into v_c;
 insert into public.pronto_branches(business_id,name) values(v_other,'Outro negócio') returning id into v_foreign;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Kitchen test '||v_owner,0,2) returning id into v_plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values(v_business,v_plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role) values(v_business,v_owner,'owner'),(v_business,v_cashier,'cashier');
 insert into public.pronto_products(business_id,branch_id,code,name,unit,price_cents)
 values(v_business,v_a,'P','Peixe','un',10000) returning id into v_product;
 insert into pronto_private.restaurant_tabs(id,business_id,branch_id,customer_label,opened_by)
 values(gen_random_uuid(),v_business,v_a,'Mesa A',v_owner) returning id into v_tab_a;
 insert into pronto_private.restaurant_tabs(id,business_id,branch_id,customer_label,opened_by)
 values(gen_random_uuid(),v_business,v_b,'Mesa B',v_owner) returning id into v_tab_b;
 insert into pronto_private.restaurant_tabs(id,business_id,branch_id,customer_label,opened_by)
 values(gen_random_uuid(),v_business,v_c,'Mesa C',v_owner) returning id into v_tab_c;
 insert into pronto_private.restaurant_tabs(id,business_id,branch_id,customer_label,opened_by)
 values(gen_random_uuid(),v_other,v_foreign,'Mesa externa',v_owner) returning id into v_tab_foreign;
 insert into pronto_private.restaurant_tab_items(id,tab_id,product_id,product_name,unit,quantity,added_by,kitchen_status,added_at)
 values(gen_random_uuid(),v_tab_a,v_product,'Peixe','un',1,v_owner,'queued',now()-interval '1 minute') returning id into v_item_a;
 insert into pronto_private.restaurant_tab_items(id,tab_id,product_id,product_name,unit,quantity,added_by,kitchen_status)
 values(gen_random_uuid(),v_tab_c,gen_random_uuid(),'Pedido noutro balcão','un',1,v_owner,'queued') returning id into v_item_c;
 insert into pronto_private.restaurant_tab_items(id,tab_id,product_id,product_name,unit,quantity,added_by,kitchen_status)
 values(gen_random_uuid(),v_tab_foreign,gen_random_uuid(),'Pedido de outro negócio','un',1,v_owner,'queued');
 insert into pronto_private.restaurant_tab_items(id,tab_id,product_id,product_name,unit,quantity,added_by,kitchen_status)
 select gen_random_uuid(),v_tab_b,gen_random_uuid(),'Pedido '||n,'un',1,v_owner,'queued' from generate_series(1,55) n;

 set local role authenticated;
 perform set_config('request.jwt.claim.sub',v_owner::text,true);
 perform public.pronto_owner_assign_staff_with_branches(v_business,v_cook,'Operador Cozinha','kitchen',array[v_a,v_b]);
 perform set_config('request.jwt.claim.sub',v_cook::text,true);
 if (select count(*) from public.pronto_memberships where user_id=v_cook and business_id=v_business and active)<>1 then
  raise exception 'restaurant_staff_login_membership_hidden';
 end if;
 if exists(select 1 from public.pronto_memberships where user_id<>v_cook) then
  raise exception 'restaurant_staff_other_memberships_visible';
 end if;
 v_result:=public.pronto_kitchen_businesses();
 if v_result#>>'{0,name}' is distinct from 'Kitchen test' or jsonb_array_length(v_result)<>1 then
  raise exception 'kitchen_grants';
 end if;
 if exists(select 1 from public.pronto_products where id=v_product) then raise exception 'kitchen_catalog_read'; end if;
 begin
  perform public.pronto_cash_control('open',jsonb_build_object(
   'business_id',v_business,'branch_id',v_a,'device_id','Caixa','opening_cash_cents',0));
  raise exception 'kitchen_cash_access';
 exception when insufficient_privilege then
  if sqlerrm<>'cash_access_denied' then raise; end if;
 end;
 begin
  perform public.pronto_restaurant_snapshot(v_business,v_a);
  raise exception 'kitchen_commercial_snapshot_access';
 exception when insufficient_privilege then
  if sqlerrm<>'restaurant_access_denied' then raise; end if;
 end;
 v_result:=public.pronto_kitchen_queue(v_business,null,null,null);
 if jsonb_array_length(v_result->'branches') is distinct from 2 or
  jsonb_array_length(v_result->'orders') is distinct from 50 or v_result->>'has_more' is distinct from 'true' or
  (v_result#>>'{orders,0,id}')::uuid is distinct from v_item_a or
  v_result#>>'{orders,0,order_label}' is distinct from 'Mesa A' or
  exists(select 1 from jsonb_array_elements(v_result->'orders') o
   where o->>'branch_id' not in(v_a::text,v_b::text) or o ? 'total_cents') then
  raise exception 'consolidated_queue_scope';
 end if;
 v_cursor:=v_result#>'{orders,49}';
 v_result:=public.pronto_kitchen_queue(v_business,null,(v_cursor->>'added_at')::timestamptz,(v_cursor->>'id')::uuid);
 if jsonb_array_length(v_result->'orders') is distinct from 6 or v_result->>'has_more' is distinct from 'false' then
  raise exception 'queue_page_dropped_orders';
 end if;
 begin
  perform public.pronto_kitchen_update(v_business,v_tab_c,v_item_c,'preparing');
  raise exception 'kitchen_unassigned_branch_update';
 exception when insufficient_privilege then
  if sqlerrm<>'kitchen_access_denied' then raise; end if;
 end;
 perform public.pronto_kitchen_update(v_business,v_tab_a,v_item_a,'preparing');
 perform public.pronto_kitchen_update(v_business,v_tab_a,v_item_a,'ready');
 v_result:=public.pronto_kitchen_queue(v_business,v_a,null,null);
 if jsonb_array_length(v_result->'orders') is distinct from 0 then raise exception 'ready_still_in_queue'; end if;
 perform set_config('request.jwt.claim.sub',v_cashier::text,true);
 v_result:=public.pronto_restaurant_snapshot(v_business,v_a);
 if v_result#>>'{tabs,0,items,0,kitchen_status}' is distinct from 'ready' then raise exception 'staff_ready_status_missing'; end if;
 perform set_config('request.jwt.claim.sub',v_owner::text,true);
 perform public.pronto_owner_staff_action('suspend',jsonb_build_object('business_id',v_business,'user_id',v_cook));
 perform set_config('request.jwt.claim.sub',v_cook::text,true);
 begin
  perform public.pronto_kitchen_queue(v_business,null,null,null);
  raise exception 'suspended_kitchen_read';
 exception when insufficient_privilege then
  if sqlerrm<>'kitchen_access_denied' then raise; end if;
 end;
end
$test$;
rollback;
