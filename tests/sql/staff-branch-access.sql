-- Run after all migrations against a local Supabase/PostgreSQL test database.
begin;
do $test$
declare
 v_owner uuid:=gen_random_uuid(); v_cashier uuid:=gen_random_uuid();
 v_business uuid; v_other_business uuid; v_plan uuid;
 v_a uuid; v_b uuid; v_other_branch uuid; v_product uuid; v_customer uuid;
 v_result jsonb;
begin
 insert into auth.users(id,email,is_anonymous) values
  (v_owner,v_owner||'@example.test',false),(v_cashier,v_cashier||'@example.test',false);
 insert into public.pronto_businesses(name) values('Branch access test') returning id into v_business;
 insert into public.pronto_businesses(name) values('Different company') returning id into v_other_business;
 insert into public.pronto_branches(business_id,name) values(v_business,'Balcão 1') returning id into v_a;
 insert into public.pronto_branches(business_id,name) values(v_business,'Balcão 2') returning id into v_b;
 insert into public.pronto_branches(business_id,name) values(v_other_business,'Outra empresa') returning id into v_other_branch;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Branch access test '||v_owner,0,2) returning id into v_plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values(v_business,v_plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role) values(v_business,v_owner,'owner');
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents) values
  (v_business,v_a,'TEST-A','Produto A',100);
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents) values
  (v_business,v_b,'TEST-B','Produto B',100) returning id into v_product;
 insert into public.pronto_customers(business_id,branch_id,name) values
  (v_business,v_a,'Cliente A');
 insert into public.pronto_customers(business_id,branch_id,name) values
  (v_business,v_b,'Cliente B') returning id into v_customer;

 set local role authenticated;
 perform set_config('request.jwt.claim.sub',v_owner::text,true);
 v_result:=public.pronto_owner_assign_staff_with_branches(v_business,v_cashier,'Operador Teste','cashier',array[v_a]);
 if v_result->'branch_ids' is distinct from to_jsonb(array[v_a]) then raise exception 'creation_scope'; end if;
 begin
  perform public.pronto_owner_set_staff_branches(v_business,v_cashier,array[v_other_branch]);
  raise exception 'foreign_branch_accepted';
 exception when invalid_parameter_value then
  if sqlerrm<>'invalid_staff_branches' then raise; end if;
 end;
 v_result:=public.pronto_owner_staff_snapshot(v_business);
 if v_result#>'{staff,0,branch_ids}' is distinct from to_jsonb(array[v_a]) then raise exception 'owner_snapshot_scope'; end if;

 perform set_config('request.jwt.claim.sub',v_cashier::text,true);
 if (select array_agg(id) from public.pronto_branches where business_id=v_business) is distinct from array[v_a] then
  raise exception 'branch_list_scope';
 end if;
 if exists(select 1 from public.pronto_products where id=v_product) then raise exception 'product_scope'; end if;
 v_result:=public.pronto_merchant_snapshot(v_business,v_a);
 if v_result->>'branch_scope_limited'<>'true' or jsonb_array_length(v_result->'branches')<>1
  or jsonb_array_length(v_result->'products')<>1 then raise exception 'merchant_snapshot_scope'; end if;
 v_result:=public.pronto_credit_snapshot(v_business,v_a);
 if jsonb_array_length(v_result->'customers')<>1 or v_result#>>'{customers,0,name}'<>'Cliente A' then
  raise exception 'credit_snapshot_scope';
 end if;
 begin
  perform public.pronto_merchant_snapshot(v_business,v_b);
  raise exception 'other_branch_snapshot_accepted';
 exception when insufficient_privilege then
  if sqlerrm<>'branch_access_denied' then raise; end if;
 end;
 begin
  perform public.pronto_merchant_action('customer_save',jsonb_build_object(
   'business_id',v_business,'branch_id',v_a,'customer_id',v_customer,'name','Alterado'));
  raise exception 'foreign_customer_mutation_accepted';
 exception when insufficient_privilege then
  if sqlerrm<>'branch_access_denied' then raise; end if;
 end;
 begin
  perform public.pronto_cash_control('open',jsonb_build_object(
   'business_id',v_business,'branch_id',v_b,'device_id','Balcao B','opening_cash_cents',0));
  raise exception 'other_branch_cash_accepted';
 exception when insufficient_privilege then
  if sqlerrm<>'branch_access_denied' then raise; end if;
 end;
 begin
  perform public.pronto_owner_set_staff_branches(v_business,v_cashier,null);
  raise exception 'staff_granted_own_access';
 exception when insufficient_privilege then
  if sqlerrm<>'owner_required' then raise; end if;
 end;
 v_result:=public.pronto_cash_control('open',jsonb_build_object(
  'business_id',v_business,'branch_id',v_a,'device_id','Balcao A','opening_cash_cents',0));
 if v_result->>'status'<>'open' then raise exception 'allowed_branch_cash_not_opened'; end if;

 perform set_config('request.jwt.claim.sub',v_owner::text,true);
 begin
  perform public.pronto_owner_set_staff_branches(v_business,v_cashier,array[v_b]);
  raise exception 'open_cash_orphaned';
 exception when invalid_parameter_value then
  if sqlerrm<>'staff_branch_cash_open' then raise; end if;
 end;
 perform public.pronto_owner_set_staff_branches(v_business,v_cashier,array[v_a,v_b]);
 perform set_config('request.jwt.claim.sub',v_cashier::text,true);
 if (select count(*) from public.pronto_branches where business_id=v_business)<>2 then raise exception 'second_branch_missing'; end if;
 perform public.pronto_merchant_snapshot(v_business,v_b);
 perform set_config('request.jwt.claim.sub',v_owner::text,true);
 perform public.pronto_owner_set_staff_branches(v_business,v_cashier,null);
 perform set_config('request.jwt.claim.sub',v_cashier::text,true);
 if (public.pronto_merchant_snapshot(v_business,v_b)->>'branch_scope_limited')<>'false' then
  raise exception 'legacy_scope_not_restored';
 end if;
end
$test$;
rollback;
