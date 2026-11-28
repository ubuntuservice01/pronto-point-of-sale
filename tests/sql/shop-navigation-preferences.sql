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
  insert into auth.users(id,email) values (v_owner,v_owner||'@example.test'),
    (v_cashier,v_cashier||'@example.test'),(v_other_owner,v_other_owner||'@example.test');
  insert into public.pronto_businesses(name) values('Navigation settings test') returning id into v_business;
  insert into public.pronto_businesses(name) values('Other business') returning id into v_other_business;
  insert into public.pronto_plans(name,price_cents,duration_days)
    values('Navigation settings test '||v_owner,0,2) returning id into v_plan;
  insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values
    (v_business,v_plan,now()+interval '1 day'),(v_other_business,v_plan,now()+interval '1 day');
  insert into public.pronto_memberships(business_id,user_id,role) values
    (v_business,v_owner,'owner'),(v_business,v_cashier,'cashier'),(v_other_business,v_other_owner,'owner');

  set local role authenticated;
  perform set_config('request.jwt.claim.sub',v_owner::text,true);
  insert into public.pronto_shop_navigation_preferences values
    (v_business,'cashier','counter',array['cash','held']),
    (v_business,'stock','inventory',array['products']);
  insert into public.pronto_shop_navigation_preferences values(v_business,'cashier','cash',array['held','counter'])
    on conflict(business_id,role) do update set start_view=excluded.start_view,shortcut_views=excluded.shortcut_views;
  begin
    update public.pronto_shop_navigation_preferences set start_view='invalid' where business_id=v_business;
    raise exception 'unknown view accepted';
  exception when check_violation then null;
  end;

  perform set_config('request.jwt.claim.sub',v_cashier::text,true);
  if (select start_view from public.pronto_shop_navigation_preferences where business_id=v_business)
    is distinct from 'cash' then raise exception 'cashier cannot load own role preferences'; end if;
  update public.pronto_shop_navigation_preferences set start_view=null where business_id=v_business;
  if found then raise exception 'cashier changed preferences'; end if;

  perform set_config('request.jwt.claim.sub',v_other_owner::text,true);
  if exists(select 1 from public.pronto_shop_navigation_preferences where business_id=v_business)
    then raise exception 'cross-business read'; end if;
  begin
    insert into public.pronto_shop_navigation_preferences values(v_business,'manager',null,'{}');
    raise exception 'cross-business write';
  exception when insufficient_privilege then null;
  end;
end
$test$;
rollback;
