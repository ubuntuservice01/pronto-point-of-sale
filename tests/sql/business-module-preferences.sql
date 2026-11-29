begin;
do $test$
declare
  v_owner uuid := gen_random_uuid();
  v_cashier uuid := gen_random_uuid();
  v_other_owner uuid := gen_random_uuid();
  v_business uuid;
  v_other_business uuid;
  v_plan uuid;
begin
  insert into auth.users(id,email) values
    (v_owner,v_owner||'@example.test'),(v_cashier,v_cashier||'@example.test'),
    (v_other_owner,v_other_owner||'@example.test');
  insert into public.pronto_businesses(name) values('Module settings test') returning id into v_business;
  insert into public.pronto_businesses(name) values('Other business') returning id into v_other_business;
  insert into public.pronto_plans(name,price_cents,duration_days)
    values('Module settings test '||v_owner,0,2) returning id into v_plan;
  insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values
    (v_business,v_plan,now()+interval '1 day'),(v_other_business,v_plan,now()+interval '1 day');
  insert into public.pronto_memberships(business_id,user_id,role) values
    (v_business,v_owner,'owner'),(v_business,v_cashier,'cashier'),(v_other_business,v_other_owner,'owner');

  set local role authenticated;
  perform set_config('request.jwt.claim.sub',v_owner::text,true);
  if exists(select 1 from public.pronto_business_module_preferences where business_id=v_business) then
    raise exception 'unexpected saved defaults';
  end if;
  insert into public.pronto_business_module_preferences values(v_business,array['restaurant','purchases']);
  insert into public.pronto_business_module_preferences values(v_business,array['restaurant'])
    on conflict(business_id) do update set enabled_modules=excluded.enabled_modules;
  begin
    update public.pronto_business_module_preferences set enabled_modules=array['unknown'] where business_id=v_business;
    raise exception 'unknown module accepted';
  exception when check_violation then null;
  end;

  perform set_config('request.jwt.claim.sub',v_cashier::text,true);
  if (select enabled_modules from public.pronto_business_module_preferences where business_id=v_business)
    is distinct from array['restaurant'] then raise exception 'cashier cannot load preferences'; end if;
  update public.pronto_business_module_preferences set enabled_modules='{}' where business_id=v_business;
  if found then raise exception 'cashier changed preferences'; end if;

  perform set_config('request.jwt.claim.sub',v_other_owner::text,true);
  if exists(select 1 from public.pronto_business_module_preferences where business_id=v_business) then
    raise exception 'cross-business read';
  end if;
  insert into public.pronto_business_module_preferences values(v_other_business,'{}');
  begin
    insert into public.pronto_business_module_preferences values(v_business,'{}')
      on conflict(business_id) do update set enabled_modules=excluded.enabled_modules;
    raise exception 'cross-business write';
  exception when insufficient_privilege then null;
  end;
  if (select enabled_modules from public.pronto_business_module_preferences where business_id=v_other_business)
    is distinct from '{}'::text[] then raise exception 'empty module selection was lost'; end if;
end
$test$;
rollback;
