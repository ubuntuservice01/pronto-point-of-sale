-- Integration test for privacy, eligibility and non-monetary targeting.
begin;
set local request.method='POST';
select set_config('pronto.test_uid','11111111-1111-4111-8111-111111111111',true);
select set_config('pronto.test_role','owner',true);
do $$
declare b uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 f uuid:='aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb';
 m1 uuid:=gen_random_uuid(); m2 uuid:=gen_random_uuid();
 r1 uuid:=gen_random_uuid();r2 uuid:=gen_random_uuid();r3 uuid:=gen_random_uuid();
 c1 uuid;c2 uuid;c3 uuid; answer jsonb; today date:=(now() at time zone 'Africa/Maputo')::date;
 saleid uuid; tabid uuid;
begin
 perform public.pronto_restaurant_loyalty(b,f,'configure','{"enabled":true}'::jsonb);
 insert into pronto_private.loyalty_members
 (id,business_id,phone_normalized,display_name,verified_at,verified_by)
 values (m1,b,'+258841229991','Regresso',now(),'11111111-1111-4111-8111-111111111111'),
 (m2,b,'+258841229992','Frequencia',now(),'11111111-1111-4111-8111-111111111111');
 insert into pronto_private.loyalty_rewards
 (id,business_id,branch_id,name,kind,points_cost,enabled)
 values (r1,b,f,'Atendimento prioritario','benefit',5,true),
 (r2,b,f,'Acesso exclusivo','benefit',5,true),
 (r3,b,f,'Atendimento aniversario','benefit',5,true);
 -- Closed, eligible visits must be drawn from the same business and branch.
 for i in 1..3 loop
  saleid:=gen_random_uuid();tabid:=gen_random_uuid();
  insert into public.pronto_sales(id,business_id,branch_id,status,total_cents)
  values(saleid,b,f,'completed',10000);
  insert into pronto_private.restaurant_tabs(id,business_id,branch_id,table_id)
  values(tabid,b,f,gen_random_uuid());
  insert into pronto_private.loyalty_visits(business_id,branch_id,member_id,
    tab_id,sale_id,paid_at,eligible_cents)
  values(b,f,case when i=1 then m1 else m2 end,tabid,saleid,
   case when i=1 then now()-interval '45 days' else now()-interval '1 day' end,10000);
 end loop;
 insert into pronto_private.loyalty_consents(business_id,member_id,purpose,notice_version)
 values(b,m1,'marketing','test'),(b,m2,'marketing','test');
 answer:=public.pronto_restaurant_campaigns(b,f,'create',
  jsonb_build_object('kind','winback','title','Regresso apos 30 dias',
   'reward_id',r1,'inactive_days',30,'window_days',60));
 select id into c1 from pronto_private.loyalty_campaigns where reward_id=r1;
 if (select enabled from pronto_private.loyalty_campaigns where id=c1) then
  raise exception 'campaign should start disabled'; end if;
 perform public.pronto_restaurant_campaigns(b,f,'toggle',jsonb_build_object('campaign_id',c1,'enabled',true));
 if not pronto_private.loyalty_campaign_eligible(c1,b,f,m1) or
   pronto_private.loyalty_campaign_eligible(c1,b,f,m2) then
  raise exception 'winback segmentation leaked across members'; end if;
 perform public.pronto_restaurant_campaigns(b,f,'create',
  jsonb_build_object('kind','frequency','title','Duas visitas',
   'reward_id',r2,'min_visits',2,'window_days',30));
 select id into c2 from pronto_private.loyalty_campaigns where reward_id=r2;
 perform public.pronto_restaurant_campaigns(b,f,'toggle',jsonb_build_object('campaign_id',c2,'enabled',true));
 if not pronto_private.loyalty_campaign_eligible(c2,b,f,m2) or
  pronto_private.loyalty_campaign_eligible(c2,b,f,m1) then
  raise exception 'frequency segmentation incorrect'; end if;
 insert into pronto_private.loyalty_consents(business_id,member_id,purpose,notice_version,revoked_at)
 values(b,m2,'marketing','test',now());
 if pronto_private.loyalty_campaign_eligible(c2,b,f,m2) then
  raise exception 'revoked marketing consent still eligible'; end if;
 insert into pronto_private.loyalty_consents(business_id,member_id,purpose,notice_version)
 values(b,m2,'marketing','test');
 perform public.pronto_restaurant_campaigns(b,f,'create',
  jsonb_build_object('kind','birthday','title','Beneficio do dia',
   'reward_id',r3,'window_days',30));
 select id into c3 from pronto_private.loyalty_campaigns where reward_id=r3;
 perform public.pronto_restaurant_campaigns(b,f,'toggle',jsonb_build_object('campaign_id',c3,'enabled',true));
 update pronto_private.loyalty_members set birthday_month=extract(month from today),
 birthday_day=extract(day from today) where id=m2;
 if pronto_private.loyalty_campaign_eligible(c3,b,f,m2) then
  raise exception 'birthday eligible without separate consent'; end if;
 insert into pronto_private.loyalty_consents(business_id,member_id,purpose,notice_version)
 values(b,m2,'birthday','test');
 if not pronto_private.loyalty_campaign_eligible(c3,b,f,m2) then
  raise exception 'consented birthday not eligible'; end if;
 -- Campaign reward requests cannot evade segmentation with a forged member.
 begin
  insert into pronto_private.loyalty_reward_requests
  (business_id,branch_id,tab_id,session_id,reward_id,member_id,request_key)
  values(b,f,gen_random_uuid(),gen_random_uuid(),r3,m1,gen_random_uuid());
  raise exception 'unauthorised campaign benefit accepted';
 exception when sqlstate '42501' then null;
 end;
 answer:=public.pronto_restaurant_campaigns(b,f,'list','{}'::jsonb);
 if jsonb_array_length(answer->'campaigns')<>3 then
  raise exception 'staff campaign list missing'; end if;
 perform set_config('pronto.test_role','cashier',true);
 begin
  perform public.pronto_restaurant_campaigns(b,f,'toggle',
    jsonb_build_object('campaign_id',c1,'enabled',false));
  raise exception 'cashier was allowed to change campaign';
 exception when sqlstate '42501' then null;
 end;
 if has_table_privilege('authenticated','pronto_private.loyalty_campaigns','SELECT')
 or has_table_privilege('anon','pronto_private.loyalty_campaigns','SELECT')
 or has_function_privilege('anon','public.pronto_restaurant_campaigns(uuid,uuid,text,jsonb)','EXECUTE')
 then raise exception 'campaign privacy regression'; end if;
end $$;
rollback;
