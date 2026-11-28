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
  insert into public.pronto_businesses(name) values('Visual identity test') returning id into v_business;
  insert into public.pronto_businesses(name) values('Other shop') returning id into v_other_business;
  insert into public.pronto_plans(name,price_cents,duration_days)
    values('Visual identity test '||v_owner,0,2) returning id into v_plan;
  insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values
    (v_business,v_plan,now()+interval '1 day'),(v_other_business,v_plan,now()+interval '1 day');
  insert into public.pronto_memberships(business_id,user_id,role) values
    (v_business,v_owner,'owner'),(v_business,v_cashier,'cashier'),(v_other_business,v_other_owner,'owner');

  set local role authenticated;
  perform set_config('request.jwt.claim.sub',v_owner::text,true);
  insert into public.pronto_document_settings(business_id,display_name,primary_color)
    values(v_business,'Café Teste','#FFFF00');
  if (select app_branding_enabled from public.pronto_document_settings where business_id=v_business)
    is distinct from false then raise exception 'visual identity must be opt-in'; end if;
  update public.pronto_document_settings set app_branding_enabled=true where business_id=v_business;

  perform set_config('request.jwt.claim.sub',v_cashier::text,true);
  if (select app_branding_enabled from public.pronto_document_settings where business_id=v_business)
    is distinct from true then raise exception 'cashier cannot load commercial identity'; end if;
  update public.pronto_document_settings set app_branding_enabled=false where business_id=v_business;
  if found then raise exception 'cashier changed owner branding'; end if;

  perform set_config('request.jwt.claim.sub',v_other_owner::text,true);
  if exists(select 1 from public.pronto_document_settings where business_id=v_business)
    then raise exception 'cross-business read'; end if;

  perform set_config('request.jwt.claim.sub',v_owner::text,true);
  update public.pronto_document_settings set app_branding_enabled=false where business_id=v_business;
  if not exists(select 1 from public.pronto_document_settings
    where business_id=v_business and not app_branding_enabled and primary_color='#FFFF00')
    then raise exception 'disabling store branding changed document identity'; end if;
end
$test$;
rollback;
