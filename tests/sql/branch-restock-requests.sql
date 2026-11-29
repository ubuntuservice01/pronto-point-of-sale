-- All fixtures, including dispatch and receipt, are rolled back.
begin;
do $test$
declare
 v_owner uuid:=gen_random_uuid(); v_cashier uuid:=gen_random_uuid(); v_stock uuid:=gen_random_uuid();
 v_company uuid; v_other uuid; v_plan uuid; v_warehouse uuid; v_counter uuid; v_foreign uuid;
 v_source_product uuid; v_dest_product uuid; v_request uuid:=gen_random_uuid();
 v_second uuid:=gen_random_uuid(); v_transfer uuid; v_data jsonb; v_result jsonb;
begin
 insert into auth.users(id,email,is_anonymous) values
  (v_owner,v_owner||'@example.test',false),(v_cashier,v_cashier||'@example.test',false),
  (v_stock,v_stock||'@example.test',false);
 insert into public.pronto_businesses(name) values('Restock test') returning id into v_company;
 insert into public.pronto_businesses(name) values('Other restock company') returning id into v_other;
 insert into public.pronto_branches(business_id,name) values(v_company,'Armazém') returning id into v_warehouse;
 insert into public.pronto_branches(business_id,name) values(v_company,'Balcão 1') returning id into v_counter;
 insert into public.pronto_branches(business_id,name) values(v_other,'Outro armazém') returning id into v_foreign;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Restock '||v_owner,0,2) returning id into v_plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values(v_company,v_plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values
  (v_company,v_owner,'owner',null),(v_company,v_cashier,'cashier',array[v_counter]),
  (v_company,v_stock,'stock',array[v_warehouse]);
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock)
 values(v_company,v_warehouse,'2M','Cerveja 2M',5000,30) returning id into v_source_product;
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock)
 values(v_company,v_counter,'2M','Cerveja 2M',5000,0) returning id into v_dest_product;
 insert into public.pronto_batches(business_id,product_id,lot_number,qty)
 values(v_company,v_source_product,'TEST-LOT',30);

 set local role authenticated;
 perform set_config('request.jwt.claim.sub',v_cashier::text,true);
 v_data:=jsonb_build_object('business_id',v_company,'branch_id',v_counter,'source_branch_id',v_warehouse,
  'product_id',v_dest_product,'quantity','20','request_id',v_request);
 begin
  perform public.pronto_restock_action('request',v_data||jsonb_build_object('source_branch_id',v_foreign));
  raise exception 'cross_company_request_accepted';
 exception when invalid_parameter_value then
  if sqlerrm<>'restock_invalid_source' then raise; end if;
 end;
 perform public.pronto_restock_action('request',v_data);
 perform public.pronto_restock_action('request',v_data);
 perform public.pronto_restock_action('request',v_data||jsonb_build_object('request_id',v_second,'quantity','100'));
 v_result:=public.pronto_restock_snapshot(v_company,v_counter);
 if jsonb_array_length(v_result->'requests') is distinct from 2 or
  (select stock from public.pronto_products where id=v_dest_product) is distinct from 0 then
  raise exception 'request_duplicate_or_stock_changed';
 end if;
 begin
  perform public.pronto_restock_action('dispatch',v_data);
  raise exception 'cashier_approved';
 exception when insufficient_privilege then
  if sqlerrm<>'restock_management_required' then raise; end if;
 end;
 begin
  perform public.pronto_restock_snapshot(v_company,v_warehouse);
  raise exception 'cashier_read_warehouse_requests';
 exception when insufficient_privilege then
  if sqlerrm<>'restock_access_denied' then raise; end if;
 end;

 begin
  perform public.pronto_restock_decision_notices(v_company,v_counter,0,v_request);
  raise exception 'cashier_received_management_notice';
 exception when insufficient_privilege then
  if sqlerrm<>'restock_management_required' then raise; end if;
 end;
 perform set_config('request.jwt.claim.sub',v_stock::text,true);
 v_result:=public.pronto_restock_decision_notices(v_company,v_warehouse,0,v_request);
 if v_result->>'total' is distinct from '2' or v_result#>>'{detail,id}' is distinct from v_request::text
  or v_result#>>'{detail,can_dispatch}' is distinct from 'false' or v_result#>>'{detail,can_reject}' is distinct from 'true' then
  raise exception 'source_only_role_gained_dispatch_or_lost_rejection';
 end if;
 begin
  perform public.pronto_restock_decision_notices(v_company,v_foreign,0,null);
  raise exception 'foreign_branch_received_requests';
 exception when insufficient_privilege then
  if sqlerrm<>'restock_access_denied' then raise; end if;
 end;
 perform set_config('request.jwt.claim.sub',v_owner::text,true);
 v_result:=public.pronto_restock_decision_notices(v_company,v_counter,0,v_request);
 if v_result->>'total' is distinct from '0' or v_result->>'detail' is not null then
  raise exception 'destination_received_source_notice';
 end if;
 v_result:=public.pronto_restock_decision_notices(v_company,v_warehouse,0,v_request);
 if v_result#>>'{detail,can_dispatch}' is distinct from 'true' then
  raise exception 'owner_access_to_dispatch_missing';
 end if;
 v_data:=v_data||jsonb_build_object('branch_id',v_warehouse);
 if (select stock from public.pronto_products where id=v_source_product) is distinct from 30 then
  raise exception 'request_changed_source_stock';
 end if;
 begin
  perform public.pronto_restock_action('dispatch',v_data||jsonb_build_object('request_id',v_second));
  raise exception 'insufficient_stock_dispatch';
 exception when invalid_parameter_value then
  if sqlerrm<>'transfer_insufficient_valid_stock' then raise; end if;
 end;
 perform public.pronto_restock_action('reject',v_data||jsonb_build_object('request_id',v_second,'reason','Stock insuficiente'));
 v_result:=public.pronto_restock_decision_notices(v_company,v_warehouse,0,v_second);
 if v_result->>'total' is distinct from '1' or v_result#>>'{detail,status}' is distinct from 'rejected' then
  raise exception 'rejected_request_still_notified';
 end if;
 v_transfer:=(public.pronto_restock_action('dispatch',v_data)->>'transfer_id')::uuid;
 if (public.pronto_restock_action('dispatch',v_data)->>'transfer_id')::uuid is distinct from v_transfer or
  (select stock from public.pronto_products where id=v_source_product) is distinct from 10 or
  (select stock from public.pronto_products where id=v_dest_product) is distinct from 0 then
  raise exception 'dispatch_stock_or_duplicate';
 end if;
 v_result:=public.pronto_restock_decision_notices(v_company,v_warehouse,0,v_request);
 if v_result->>'total' is distinct from '0' or v_result#>>'{detail,status}' is distinct from 'in_transit' then
  raise exception 'dispatched_request_still_notified';
 end if;
 perform public.pronto_transfer_action('receive',jsonb_build_object('business_id',v_company,'transfer_id',v_transfer));
 if (select stock from public.pronto_products where id=v_dest_product) is distinct from 20 then
  raise exception 'receipt_stock';
 end if;
 perform set_config('request.jwt.claim.sub',v_cashier::text,true);
 v_result:=public.pronto_restock_snapshot(v_company,v_counter);
 if not exists(select 1 from jsonb_array_elements(v_result->'requests') r where r->>'status'='received')
  or not exists(select 1 from jsonb_array_elements(v_result->'requests') r where r->>'status'='rejected'
   and r->>'rejection_reason'='Stock insuficiente') then
  raise exception 'request_status';
 end if;
end
$test$;
rollback;
