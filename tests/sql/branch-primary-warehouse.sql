-- Exercise configuration and request routing with isolated fixtures.
begin;
do $test$
declare
 v_owner uuid:=gen_random_uuid(); v_cashier uuid:=gen_random_uuid();
 v_business uuid; v_other uuid; v_plan uuid; v_store uuid; v_counter uuid; v_alt uuid; v_foreign uuid;
 v_product uuid; v_request uuid:=gen_random_uuid(); v_payload jsonb; v_result jsonb;
begin
 insert into auth.users(id,email,is_anonymous) values
  (v_owner,v_owner||'@example.test',false),(v_cashier,v_cashier||'@example.test',false);
 insert into public.pronto_businesses(name) values('Warehouse test') returning id into v_business;
 insert into public.pronto_businesses(name) values('Other warehouse company') returning id into v_other;
 insert into public.pronto_branches(business_id,name) values(v_business,'Depósito Norte') returning id into v_store;
 insert into public.pronto_branches(business_id,name) values(v_business,'Balcão 1') returning id into v_counter;
 insert into public.pronto_branches(business_id,name) values(v_business,'Depósito Sul') returning id into v_alt;
 insert into public.pronto_branches(business_id,name,location_type)
 values(v_other,'Outro armazém','warehouse') returning id into v_foreign;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Warehouse '||v_owner,0,2) returning id into v_plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values(v_business,v_plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values
  (v_business,v_owner,'owner',null),(v_business,v_cashier,'cashier',array[v_counter]);
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock)
 values(v_business,v_counter,'2M','Cerveja 2M',5000,0) returning id into v_product;

 set local role authenticated;
 perform set_config('request.jwt.claim.sub',v_cashier::text,true);
 v_result:=public.pronto_restock_snapshot(v_business,v_counter);
 if v_result->>'primary_source_id' is not null or jsonb_array_length(v_result->'sources')<>2 then
  raise exception 'unconfigured_branch_behavior_changed';
 end if;
 v_payload:=jsonb_build_object('business_id',v_business,'branch_id',v_counter,'location_type','counter');
 begin
  perform public.pronto_manage_branch('configure_location',v_payload);
  raise exception 'cashier_configured_branch';
 exception when insufficient_privilege then
  if sqlerrm<>'owner_required' then raise; end if;
 end;

 perform set_config('request.jwt.claim.sub',v_owner::text,true);
 begin
  perform public.pronto_manage_branch('configure_location',v_payload||jsonb_build_object('primary_warehouse_id',v_foreign));
  raise exception 'foreign_warehouse_accepted';
 exception when invalid_parameter_value then
  if sqlerrm<>'warehouse_unavailable' then raise; end if;
 end;
 perform public.pronto_manage_branch('configure_location',jsonb_build_object(
  'business_id',v_business,'branch_id',v_store,'location_type','warehouse'));
 perform public.pronto_manage_branch('configure_location',v_payload||jsonb_build_object('primary_warehouse_id',v_store));
 v_result:=public.pronto_manage_branch('list',jsonb_build_object('business_id',v_business));
 if not exists(select 1 from jsonb_array_elements(v_result->'branches') b
  where b->>'id'=v_counter::text and b->>'primary_warehouse_id'=v_store::text) then
  raise exception 'warehouse_missing_from_branch_list';
 end if;
 begin
  perform public.pronto_manage_branch('deactivate',jsonb_build_object('business_id',v_business,'branch_id',v_store));
  raise exception 'linked_warehouse_deactivated';
 exception when invalid_parameter_value then
  if sqlerrm<>'warehouse_has_counters' then raise; end if;
 end;

 perform set_config('request.jwt.claim.sub',v_cashier::text,true);
 v_result:=public.pronto_restock_snapshot(v_business,v_counter);
 if (v_result->>'primary_source_id')::uuid is distinct from v_store or
  jsonb_array_length(v_result->'sources') is distinct from 1 or
  (v_result#>>'{sources,0,id}')::uuid is distinct from v_store then
  raise exception 'automatic_source_missing';
 end if;
 v_payload:=jsonb_build_object('business_id',v_business,'branch_id',v_counter,'request_id',v_request,
  'product_id',v_product,'quantity','20','source_branch_id',v_alt);
 begin
  perform public.pronto_restock_action('request',v_payload);
  raise exception 'alternate_source_accepted';
 exception when invalid_parameter_value then
  if sqlerrm<>'restock_primary_warehouse_required' then raise; end if;
 end;
 perform public.pronto_restock_action('request',v_payload||jsonb_build_object('source_branch_id',v_store));
 perform set_config('request.jwt.claim.sub',v_owner::text,true);
 perform public.pronto_manage_branch('configure_location',jsonb_build_object(
  'business_id',v_business,'branch_id',v_alt,'location_type','warehouse'));
 perform public.pronto_manage_branch('configure_location',jsonb_build_object(
  'business_id',v_business,'branch_id',v_counter,'location_type','counter','primary_warehouse_id',v_alt));
 perform set_config('request.jwt.claim.sub',v_cashier::text,true);
 perform public.pronto_restock_action('request',v_payload||jsonb_build_object('source_branch_id',v_store));
 v_result:=public.pronto_restock_snapshot(v_business,v_counter);
 if (v_result->>'primary_source_id')::uuid is distinct from v_alt or
  v_result#>>'{requests,0,source_name}' is distinct from 'Depósito Norte' then
  raise exception 'existing_request_reassigned';
 end if;
end
$test$;
rollback;
