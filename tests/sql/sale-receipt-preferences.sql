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
  insert into public.pronto_businesses(name) values('Receipt preferences test') returning id into v_business;
  insert into public.pronto_businesses(name) values('Other shop') returning id into v_other_business;
  insert into public.pronto_plans(name,price_cents,duration_days)
    values('Receipt preferences test '||v_owner,0,2) returning id into v_plan;
  insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values
    (v_business,v_plan,now()+interval '1 day'),(v_other_business,v_plan,now()+interval '1 day');
  insert into public.pronto_memberships(business_id,user_id,role) values
    (v_business,v_owner,'owner'),(v_business,v_cashier,'cashier'),(v_other_business,v_other_owner,'owner');

  set local role authenticated;
  perform set_config('request.jwt.claim.sub',v_owner::text,true);
  insert into public.pronto_sale_receipt_preferences(business_id) values(v_business);
  if (select paper_format from public.pronto_sale_receipt_preferences where business_id=v_business)
    is distinct from '80' then raise exception 'missing thermal default'; end if;
  if (select thermal_layout from public.pronto_sale_receipt_preferences where business_id=v_business)
    is distinct from 'standard' then raise exception 'wrong default layout'; end if;
  update public.pronto_sale_receipt_preferences set thermal_layout='retail' where business_id=v_business;
  begin
    update public.pronto_sale_receipt_preferences set thermal_layout='invalid' where business_id=v_business;
    raise exception 'invalid thermal layout accepted';
  exception when check_violation then null;
  end;
  insert into public.pronto_sale_receipt_preferences(business_id,paper_format,show_logo,footer_note) values(v_business,'a4',false,'Volte sempre')
    on conflict(business_id) do update set
      paper_format=excluded.paper_format,show_logo=excluded.show_logo,footer_note=excluded.footer_note;
  begin
    update public.pronto_sale_receipt_preferences set paper_format='60' where business_id=v_business;
    raise exception 'invalid paper format accepted';
  exception when check_violation then null;
  end;

  perform set_config('request.jwt.claim.sub',v_cashier::text,true);
  if not exists(select 1 from public.pronto_sale_receipt_preferences
    where business_id=v_business and paper_format='a4' and thermal_layout='retail' and not show_logo and footer_note='Volte sempre')
    then raise exception 'cashier cannot load settings'; end if;
  update public.pronto_sale_receipt_preferences set paper_format='58',thermal_layout='standard' where business_id=v_business;
  if found then raise exception 'cashier changed preferences'; end if;

  perform set_config('request.jwt.claim.sub',v_other_owner::text,true);
  if exists(select 1 from public.pronto_sale_receipt_preferences where business_id=v_business)
    then raise exception 'cross-business read'; end if;
  begin
    insert into public.pronto_sale_receipt_preferences values(v_business,'58',true,'');
    raise exception 'cross-business write';
  exception when insufficient_privilege then null;
  end;
end
$test$;
rollback;
