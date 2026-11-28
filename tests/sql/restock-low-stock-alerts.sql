-- Branch-level low-stock alerts and request visibility. No fixtures are persisted.
begin;
do $test$
declare
 v_actor uuid:=gen_random_uuid(); v_colleague uuid:=gen_random_uuid();
 v_business uuid; v_plan uuid; v_counter uuid; v_warehouse uuid;
 v_low uuid; v_other uuid; v_request uuid:=gen_random_uuid(); v_transfer uuid;
 v_result jsonb;
begin
 insert into auth.users(id,email,is_anonymous) values
  (v_actor,v_actor||'@example.test',false),(v_colleague,v_colleague||'@example.test',false);
 insert into public.pronto_businesses(name) values('Low stock test') returning id into v_business;
 insert into public.pronto_branches(business_id,name,location_type) values(v_business,'Armazém','warehouse') returning id into v_warehouse;
 insert into public.pronto_branches(business_id,name,location_type,primary_warehouse_id)
 values(v_business,'Balcão','counter',v_warehouse) returning id into v_counter;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Low stock '||v_actor,0,2) returning id into v_plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values(v_business,v_plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values
  (v_business,v_actor,'cashier',array[v_counter]),(v_business,v_colleague,'cashier',array[v_counter]);
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock,min_stock)
 values(v_business,v_counter,'LOW','Cerveja',1000,8,10) returning id into v_low;
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock,min_stock) values
  (v_business,v_counter,'AT','Água',1000,10,10),
  (v_business,v_counter,'OFF','Sem mínimo',1000,0,0);
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock,min_stock)
 values(v_business,v_warehouse,'OTHER','Armazém',1000,1,10) returning id into v_other;
 insert into pronto_private.restock_requests(id,business_id,source_branch_id,target_branch_id,
  product_id,product_name,quantity,unit,requested_by)
 values(v_request,v_business,v_warehouse,v_counter,v_low,'Cerveja',4,'un',v_colleague);

 set local role authenticated;
 perform set_config('request.jwt.claim.sub',v_actor::text,true);
 v_result:=public.pronto_restock_snapshot(v_business,v_counter);
 if jsonb_array_length(v_result->'low_stock') is distinct from 1
  or (v_result#>>'{low_stock,0,id}')::uuid is distinct from v_low
  or v_result#>>'{low_stock,0,request_status}' is distinct from 'pending'
  or jsonb_array_length(v_result->'requests') is distinct from 0 then
  raise exception 'low_stock_scope_or_pending_status';
 end if;

 reset role;
 insert into public.pronto_stock_transfers(business_id,source_branch_id,target_branch_id,sent_by,reason,idempotency_key,request_hash)
 values(v_business,v_warehouse,v_counter,v_colleague,'Teste de reposição',v_request,'test')
 returning id into v_transfer;
 update pronto_private.restock_requests set transfer_id=v_transfer where id=v_request;
 set local role authenticated;
 v_result:=public.pronto_restock_snapshot(v_business,v_counter);
 if v_result#>>'{low_stock,0,request_status}' is distinct from 'in_transit' then
  raise exception 'in_transit_status_missing';
 end if;
 begin
  perform public.pronto_restock_snapshot(v_business,v_warehouse);
  raise exception 'cashier_read_other_branch_stock';
 exception when insufficient_privilege then
  if sqlerrm<>'restock_access_denied' then raise; end if;
 end;
 reset role;
 update public.pronto_stock_transfers set status='cancelled' where id=v_transfer;
 set local role authenticated;
 v_result:=public.pronto_restock_snapshot(v_business,v_counter);
 if v_result#>>'{low_stock,0,request_status}' is not null then
  raise exception 'cancelled_request_still_active';
 end if;
end
$test$;
rollback;
