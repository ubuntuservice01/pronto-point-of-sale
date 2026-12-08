-- Disposable FIFO lot / protected hold / expiry / post-expiry refund tests.
begin;
set local request.method='POST';
select set_config('pronto.test_uid','11111111-1111-4111-8111-111111111111',true);
select set_config('pronto.test_role','owner',true);
do $$
declare b uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
f uuid:='aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb';
tab1 uuid:='aaaa1111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
tab2 uuid:='aaaa2222-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
sale1 uuid:='aaaa1111-bbbb-4aaa-8aaa-aaaaaaaaaaaa';
sale2 uuid:='aaaa2222-bbbb-4aaa-8aaa-aaaaaaaaaaaa';
guest1 uuid:='aaaa1111-cccc-4aaa-8aaa-aaaaaaaaaaaa';
guest2 uuid:='aaaa2222-cccc-4aaa-8aaa-aaaaaaaaaaaa';
reward uuid:='aaaa1111-dddd-4aaa-8aaa-aaaaaaaaaaaa';
key1 uuid:='aaaa1111-eeee-4aaa-8aaa-aaaaaaaaaaaa';
key2 uuid:='aaaa2222-eeee-4aaa-8aaa-aaaaaaaaaaaa';
key3 uuid:='aaaa3333-eeee-4aaa-8aaa-aaaaaaaaaaaa';
key4 uuid:='aaaa4444-eeee-4aaa-8aaa-aaaaaaaaaaaa';
key5 uuid:='aaaa5555-eeee-4aaa-8aaa-aaaaaaaaaaaa';
key6 uuid:='aaaa6666-eeee-4aaa-8aaa-aaaaaaaaaaaa';
key7 uuid:='aaaa7777-eeee-4aaa-8aaa-aaaaaaaaaaaa';
tab3 uuid:='aaaa3333-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
guest3 uuid:='aaaa3333-cccc-4aaa-8aaa-aaaaaaaaaaaa';
slug3 uuid:='aaaa3333-dddd-4aaa-8aaa-aaaaaaaaaaaa';
request_id uuid;
member uuid; response jsonb; response2 jsonb; slug2 uuid;
 lot uuid; grant_id uuid; test_lot uuid; expired integer; batch_result jsonb; new_sale uuid:=gen_random_uuid(); new_tab uuid:=gen_random_uuid(); v_visit uuid; v_rule uuid;
 fifo_sale_a uuid:=gen_random_uuid(); fifo_sale_b uuid:=gen_random_uuid();
 fifo_tab_a uuid:=gen_random_uuid(); fifo_tab_b uuid:=gen_random_uuid();
 fifo_visit_a uuid; fifo_visit_b uuid; fifo_ledger_a uuid; fifo_ledger_b uuid;
 fifo_lot_a uuid; fifo_lot_b uuid; fifo_reward uuid:=gen_random_uuid(); fifo_key uuid:=gen_random_uuid();
begin
 perform public.pronto_restaurant_loyalty(b,f,'configure','{"enabled":true}'::jsonb);
 perform public.pronto_restaurant_loyalty(b,f,'rule',
  '{"kind":"visit","points":5,"min_spend_cents":100,"visits_required":1,"window_days":30,"priority":0}'::jsonb);
 insert into public.pronto_sales(id,business_id,branch_id,status,total_cents)
 values(sale1,b,f,'completed',500),(sale2,b,f,'completed',500);
 insert into pronto_private.restaurant_tabs(id,business_id,branch_id,table_id)
 values(tab1,b,f,gen_random_uuid()),(tab2,b,f,gen_random_uuid());
 insert into pronto_private.restaurant_table_qr(table_id,business_id,branch_id,slug)
 select t.table_id,t.business_id,t.branch_id,gen_random_uuid()
 from pronto_private.restaurant_tabs t where t.id in(tab1,tab2);
 insert into pronto_private.restaurant_guest_sessions
 (id,business_id,branch_id,table_id,tab_id,qr_slug,token_hash,
  credential_rotated,reference,status,expires_at)
 select case when t.id=tab1 then guest1 else guest2 end,
  b,f,t.table_id,t.id,q.slug,extensions.digest(repeat('a',64),'sha256'),true,
  case when t.id=tab1 then 'AAA11111' else 'AAA22222' end,'authorized',
  now()+interval '1 hour'
 from pronto_private.restaurant_tabs t join pronto_private.restaurant_table_qr q
  on q.table_id=t.table_id where t.id in(tab1,tab2);
 insert into pronto_private.restaurant_guest_profiles(session_id,name,phone)
 values(guest1,'Cliente Fidelizado','+258841234567'),(guest2,'Cliente Fidelizado','+258841234567');
 perform public.pronto_restaurant_loyalty(b,f,'verify',
  jsonb_build_object('session_id',guest1,'present',true));
 perform public.pronto_restaurant_loyalty(b,f,'verify',
  jsonb_build_object('session_id',guest2,'present',true));
 select member_id into member from pronto_private.loyalty_verified_sessions where session_id=guest1;
 update pronto_private.restaurant_tabs set state='paid',closed_at=now(),sale_id=sale1 where id=tab1;

 -- Two valid independent operations: earned credits exist as FIFO lots.
 if (select count(*) from pronto_private.loyalty_point_lots
     where business_id=b and member_id=member)<>1 then
  raise exception 'paid grant did not create exactly one FIFO lot';
 end if;
 select id into lot from pronto_private.loyalty_point_lots
  where business_id=b and member_id=member;
 insert into pronto_private.loyalty_rewards
  (id,business_id,branch_id,name,kind,points_cost,enabled)
 values(reward,b,f,'Benefício de fidelização','benefit',3,true);
 response:=public.pronto_restaurant_loyalty_reservation(b,f,'reserve',
  jsonb_build_object('request_key',key1,'tab_id',tab2,'reward_id',reward));
 if response->>'status'<>'reserved' then raise exception 'FIFO hold not created'; end if;
 if (select coalesce(sum(points),0) from pronto_private.loyalty_lot_allocations
  where lot_id=lot and status='reserved')<>3 then
  raise exception 'reservation not backed by FIFO lot';
 end if;
 update pronto_private.loyalty_point_lots
  set granted_at=now()-interval '2 days',
      expires_at=now()-interval '1 day' where id=lot;
 expired:=pronto_private.loyalty_expire_member(b,member);
 if expired<>2 then raise exception 'expiry consumed protected reservation: %',expired; end if;
 if (select coalesce(sum(points_delta),0) from pronto_private.loyalty_ledger
  where business_id=b and member_id=member)<>3 then
  raise exception 'expiry over-debited';
 end if;
 if (select status from pronto_private.loyalty_redemptions
  where business_id=b and request_key=key1)<>'reserved' then
  raise exception 'expiry cancelled active reservation';
 end if;
 perform public.pronto_restaurant_loyalty_reservation(b,f,'release',
  jsonb_build_object('request_key',key1));
 expired:=pronto_private.loyalty_expire_member(b,member);
 if expired<>3 then raise exception 'released expired points restored instead of expiring: %',expired; end if;
 if pronto_private.loyalty_expire_member(b,member)<>0 then
  raise exception 'expiry not idempotent';
 end if;
 if (select coalesce(sum(points_delta),0) from pronto_private.loyalty_ledger
  where business_id=b and member_id=member)<>0 then
  raise exception 'expiry did not reconcile wallet to zero';
 end if;
 -- A distinct legitimate credit expires; its later refund must not deduct twice.
 insert into public.pronto_sales(id,business_id,branch_id,status,total_cents)
 values(new_sale,b,f,'completed',500);
 insert into pronto_private.restaurant_tabs(id,business_id,branch_id,table_id)
 values(new_tab,b,f,gen_random_uuid());
 insert into pronto_private.loyalty_visits(business_id,branch_id,member_id,tab_id,sale_id,paid_at,eligible_cents)
 values(b,f,member,new_tab,new_sale,now(),500) returning id into v_visit;
 select id into v_rule from pronto_private.loyalty_rule_versions
  where business_id=b limit 1;
 insert into pronto_private.loyalty_ledger
  (business_id,member_id,kind,points_delta,rule_version_id,completed_visit_id,source_visits)
 values(b,member,'grant',4,v_rule,v_visit,array[v_visit]) returning id into grant_id;
 select id into test_lot from pronto_private.loyalty_point_lots
  where grant_ledger_id=grant_id;
 if test_lot is null then raise exception 'second lot missing'; end if;
 update pronto_private.loyalty_point_lots
  set granted_at=now()-interval '2 days',expires_at=now()-interval '1 day'
  where id=test_lot;
 if pronto_private.loyalty_expire_member(b,member)<>4 then
  raise exception 'second lot did not expire';
 end if;
 insert into pronto_private.loyalty_ledger
  (business_id,member_id,kind,points_delta,rule_version_id,completed_visit_id,reverses_id)
 values(b,member,'refund_reversal',-4,v_rule,v_visit,grant_id);
 if (select points_delta from pronto_private.loyalty_ledger
  where reverses_id=grant_id)<>0 then
  raise exception 'refund double-debited already expired grant';
 end if;
 if (select coalesce(sum(points_delta),0) from pronto_private.loyalty_ledger
  where business_id=b and member_id=member)<>0 then
  raise exception 'expired refund made negative balance';
 end if;
 -- FIFO with two different credits: the older 3-point lot must be
 -- allocated before the later 4-point lot for a 5-point reward.
 insert into public.pronto_sales(id,business_id,branch_id,status,total_cents)
 values(fifo_sale_a,b,f,'completed',500),(fifo_sale_b,b,f,'completed',500);
 insert into pronto_private.restaurant_tabs(id,business_id,branch_id,table_id)
 values(fifo_tab_a,b,f,gen_random_uuid()),(fifo_tab_b,b,f,gen_random_uuid());
 insert into pronto_private.loyalty_visits
  (business_id,branch_id,member_id,tab_id,sale_id,paid_at,eligible_cents)
 values(b,f,member,fifo_tab_a,fifo_sale_a,now()-interval '20 days',500)
 returning id into fifo_visit_a;
 insert into pronto_private.loyalty_visits
  (business_id,branch_id,member_id,tab_id,sale_id,paid_at,eligible_cents)
 values(b,f,member,fifo_tab_b,fifo_sale_b,now(),500)
 returning id into fifo_visit_b;
 insert into pronto_private.loyalty_ledger
  (business_id,member_id,kind,points_delta,rule_version_id,completed_visit_id,source_visits,created_at)
 values(b,member,'grant',3,v_rule,fifo_visit_a,array[fifo_visit_a],now()-interval '20 days')
 returning id into fifo_ledger_a;
 insert into pronto_private.loyalty_ledger
  (business_id,member_id,kind,points_delta,rule_version_id,completed_visit_id,source_visits)
 values(b,member,'grant',4,v_rule,fifo_visit_b,array[fifo_visit_b])
 returning id into fifo_ledger_b;
 select id into fifo_lot_a from pronto_private.loyalty_point_lots where grant_ledger_id=fifo_ledger_a;
 select id into fifo_lot_b from pronto_private.loyalty_point_lots where grant_ledger_id=fifo_ledger_b;
 insert into pronto_private.loyalty_rewards
  (id,business_id,branch_id,name,kind,points_cost,enabled)
 values(fifo_reward,b,f,'Benefício FIFO de teste','benefit',5,true);
 perform public.pronto_restaurant_loyalty_reservation(b,f,'reserve',
   jsonb_build_object('request_key',fifo_key,'tab_id',tab2,'reward_id',fifo_reward));
 if (select coalesce(sum(points),0) from pronto_private.loyalty_lot_allocations
   where lot_id=fifo_lot_a and status='reserved')<>3 or
    (select coalesce(sum(points),0) from pronto_private.loyalty_lot_allocations
   where lot_id=fifo_lot_b and status='reserved')<>2 then
  raise exception 'FIFO did not allocate the older lot first';
 end if;
 perform public.pronto_restaurant_loyalty_reservation(b,f,'release',
   jsonb_build_object('request_key',fifo_key));

 -- Periodic executor is bounded, idempotent and never has direct API access.
 begin
  perform pronto_private.loyalty_expire_due_batch(0);
  raise exception 'invalid expiry batch size was accepted';
 exception when sqlstate '22023' then null;
 end;
 begin
  perform pronto_private.loyalty_expire_due_batch(501);
  raise exception 'oversized expiry batch size was accepted';
 exception when sqlstate '22023' then null;
 end;
 batch_result:=pronto_private.loyalty_expire_due_batch(10);
 if batch_result->>'points_expired'<>'0' then
  raise exception 'idempotent expiry batch charged previously processed lots';
 end if;
 if has_function_privilege('anon',
  'pronto_private.loyalty_expire_due_batch(integer)','EXECUTE')
  or has_function_privilege('authenticated',
  'pronto_private.loyalty_expire_due_batch(integer)','EXECUTE') then
  raise exception 'expiry batch exposed to API roles';
 end if;
 -- Other tenant must not be able to create or see a valid loyalty lot.
 if exists(select 1 from pronto_private.loyalty_point_lots
    where business_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') then
  raise exception 'cross tenant lot leakage';
 end if;
end $$;
rollback;
