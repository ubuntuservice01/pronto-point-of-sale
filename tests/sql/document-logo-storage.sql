begin;
do $test$
declare
 owner_id uuid := gen_random_uuid();
 cashier_id uuid := gen_random_uuid();
 other_id uuid := gen_random_uuid();
 business_id uuid;
 other_business_id uuid;
 plan_id uuid;
 logo_id uuid := gen_random_uuid();
 logo_name text;
begin
 insert into auth.users(id,email) values
  (owner_id,owner_id || '@example.test'),(cashier_id,cashier_id || '@example.test'),
  (other_id,other_id || '@example.test');
 insert into public.pronto_businesses(name) values('Logo test') returning id into business_id;
 insert into public.pronto_businesses(name) values('Other logo test') returning id into other_business_id;
 insert into public.pronto_plans(name,price_cents,duration_days)
  values('Logo test ' || owner_id,0,2) returning id into plan_id;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values
  (business_id,plan_id,now()+interval '1 day'),(other_business_id,plan_id,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role) values
  (business_id,owner_id,'owner'),(business_id,cashier_id,'cashier'),(other_business_id,other_id,'owner');

 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 logo_name := business_id || '/' || logo_id || '.png';
 insert into storage.objects(bucket_id,name) values('pronto-document-logos',logo_name);
 if not exists(select 1 from storage.objects where name=logo_name) then
  raise exception 'Owner cannot read saved logo';
 end if;
 begin
  insert into storage.objects(bucket_id,name)
   values('pronto-document-logos',business_id || '/deadbeef-0000-0000-000000000000.png');
  raise exception 'Malformed object name accepted';
 exception when insufficient_privilege then null;
 end;

 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 if not exists(select 1 from storage.objects where name=logo_name) then
  raise exception 'Cashier cannot see logo for own business';
 end if;
 begin
  insert into storage.objects(bucket_id,name)
   values('pronto-document-logos',business_id || '/' || gen_random_uuid() || '.jpg');
  raise exception 'Cashier can upload logo';
 exception when insufficient_privilege then null;
 end;

 perform set_config('request.jwt.claim.sub',other_id::text,true);
 if exists(select 1 from storage.objects where name=logo_name) then
  raise exception 'Cross-company logo disclosure';
 end if;
 begin
  insert into storage.objects(bucket_id,name)
   values('pronto-document-logos',business_id || '/' || gen_random_uuid() || '.webp');
  raise exception 'Cross-company logo upload';
 exception when insufficient_privilege then null;
 end;
end
$test$;
rollback;
