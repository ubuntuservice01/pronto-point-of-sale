begin;
do $test$
declare
  v_owner uuid := gen_random_uuid();
  v_cashier uuid := gen_random_uuid();
  v_other_owner uuid := gen_random_uuid();
  v_business uuid;
  v_other_business uuid;
  v_branch uuid;
  v_second_branch uuid;
  v_other_branch uuid;
  v_product uuid;
  v_second_product uuid;
  v_plan uuid;
begin
  insert into auth.users(id,email) values (v_owner,v_owner||'@example.test'),
    (v_cashier,v_cashier||'@example.test'),(v_other_owner,v_other_owner||'@example.test');
  insert into public.pronto_businesses(name) values('Sales catalogue test') returning id into v_business;
  insert into public.pronto_businesses(name) values('Other business') returning id into v_other_business;
  insert into public.pronto_branches(business_id,name) values(v_business,'Counter one') returning id into v_branch;
  insert into public.pronto_branches(business_id,name) values(v_business,'Counter two') returning id into v_second_branch;
  insert into public.pronto_branches(business_id,name) values(v_other_business,'Other branch') returning id into v_other_branch;
  insert into public.pronto_products(business_id,branch_id,code,name,price_cents) values
    (v_business,v_branch,'A','Water',100) returning id into v_product;
  insert into public.pronto_products(business_id,branch_id,code,name,price_cents) values
    (v_business,v_second_branch,'B','Juice',100) returning id into v_second_product;
  insert into public.pronto_plans(name,price_cents,duration_days)
    values('Sales catalogue test '||v_owner,0,2) returning id into v_plan;
  insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values
    (v_business,v_plan,now()+interval '1 day'),(v_other_business,v_plan,now()+interval '1 day');
  insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values
    (v_business,v_owner,'owner',null),(v_business,v_cashier,'cashier',array[v_branch]),
    (v_other_business,v_other_owner,'owner',null);

  set local role authenticated;
  perform set_config('request.jwt.claim.sub',v_owner::text,true);
  insert into public.pronto_sale_catalog_preferences values
    (v_business,v_branch,array[v_product],array['Water','Food']),
    (v_business,v_second_branch,array[v_second_product],array['Juice']);
  insert into public.pronto_sale_catalog_preferences values(v_business,v_branch,array[v_product],array['Food','Water'])
    on conflict(business_id,branch_id) do update set favorite_product_ids=excluded.favorite_product_ids,category_order=excluded.category_order;
  begin
    update public.pronto_sale_catalog_preferences set favorite_product_ids=array[v_second_product] where branch_id=v_branch;
    raise exception 'cross-branch product accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.pronto_sale_catalog_preferences values(v_business,v_other_branch,'{}','{}');
    raise exception 'cross-business branch accepted';
  exception when foreign_key_violation then null;
  end;

  perform set_config('request.jwt.claim.sub',v_cashier::text,true);
  if (select category_order from public.pronto_sale_catalog_preferences where business_id=v_business)
    is distinct from array['Food','Water'] then raise exception 'cashier cannot load own branch or can read another branch'; end if;
  update public.pronto_sale_catalog_preferences set category_order='{}' where branch_id=v_branch;
  if found then raise exception 'cashier changed catalogue'; end if;

  perform set_config('request.jwt.claim.sub',v_other_owner::text,true);
  if exists(select 1 from public.pronto_sale_catalog_preferences where business_id=v_business)
    then raise exception 'cross-business read'; end if;
end
$test$;
rollback;
