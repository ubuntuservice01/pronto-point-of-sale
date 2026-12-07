-- Disposable PostgreSQL contract tests for non-cash reward holds.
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
 if (select coalesce(sum(points_delta),0) from pronto_private.loyalty_ledger
  where business_id=b and member_id=member)<>5 then raise exception 'seed grant failed'; end if;
 perform public.pronto_restaurant_loyalty(b,f,'reward_create',
   '{"name":"Benefício de fidelização","description":"Atendimento preferencial","points_cost":3}'::jsonb);
 -- The new catalogue reward is inactive until authorised by management.
 if (select count(*) from pronto_private.loyalty_rewards where business_id=b and enabled)<>0
  then raise exception 'reward must start inactive'; end if;
 delete from pronto_private.loyalty_rewards where business_id=b;
 insert into pronto_private.loyalty_rewards(id,business_id,branch_id,name,kind,points_cost,enabled)
 values(reward,b,f,'Benefício de fidelização','benefit',3,false);
 perform public.pronto_restaurant_loyalty(b,f,'reward_toggle',
  jsonb_build_object('reward_id',reward,'enabled',true));
 if not exists(select 1 from pronto_private.loyalty_rewards where id=reward and enabled)
  then raise exception 'reward toggle failed'; end if;
 select q.slug into slug2 from pronto_private.restaurant_table_qr q
 join pronto_private.restaurant_tabs t on t.table_id=q.table_id where t.id=tab2;
 -- A QR guest requests a real benefit. This does not reserve or debit points yet.
 response:=public.pronto_restaurant_guest_reward_request(slug2,repeat('a',64),'request',
  jsonb_build_object('request_key',key3,'reward_id',reward));
 if jsonb_array_length(response->'requests')<>1
  or response->'requests'->0->>'status'<>'pending' then
  raise exception 'guest selection not recorded'; end if;
 response:=public.pronto_restaurant_guest_reward_request(slug2,repeat('a',64),'request',
  jsonb_build_object('request_key',key3,'reward_id',reward));
 if jsonb_array_length(response->'requests')<>1 then
  raise exception 'guest repeated request created duplicates'; end if;
 response:=public.pronto_restaurant_loyalty_reward_decision(b,f,'queue','{}'::jsonb);
 if jsonb_array_length(response->'pending')<>1 then
  raise exception 'staff queue missing request'; end if;
 request_id:=(response->'pending'->0->>'id')::uuid;
 response:=public.pronto_restaurant_loyalty_reward_decision(b,f,'approve',
  jsonb_build_object('request_id',request_id));
 if jsonb_array_length(response->'pending')<>0 then
  raise exception 'staff approval left request pending'; end if;
 response:=public.pronto_restaurant_guest_reward_request(slug2,repeat('a',64),'list','{}'::jsonb);
 if response->'requests'->0->>'status'<>'reserved' then
  raise exception 'guest did not see approved benefit'; end if;
 response:=public.pronto_restaurant_loyalty_reservation(b,f,'lookup',
  jsonb_build_object('request_key',key3));
 if response->>'status'<>'reserved' then raise exception 'approval did not hold points'; end if;
 response:=public.pronto_restaurant_loyalty_reward_decision(b,f,'queue','{}'::jsonb);
 if jsonb_array_length(response->'to_fulfill')<>1 then
  raise exception 'delivered queue missing'; end if;
 perform public.pronto_restaurant_loyalty_reward_decision(b,f,'fulfill',
  jsonb_build_object('request_id',request_id));
 response:=public.pronto_restaurant_guest_reward_request(slug2,repeat('a',64),'list','{}'::jsonb);
 if response->'requests'->0->>'status'<>'fulfilled' then
  raise exception 'guest did not see benefit delivery'; end if;
 response:=public.pronto_restaurant_loyalty_reservation(b,f,'release',
  jsonb_build_object('request_key',key3));
 if response->>'status'<>'released' then raise exception 'approved release failed'; end if;
 -- A customer can cancel their own unapproved request.
 response:=public.pronto_restaurant_guest_reward_request(slug2,repeat('a',64),'request',
  jsonb_build_object('request_key',key4,'reward_id',reward));
 if response->'requests'->0->>'status'<>'pending' then
  raise exception 'second request not pending'; end if;
 response:=public.pronto_restaurant_guest_reward_request(slug2,repeat('a',64),'cancel',
  jsonb_build_object('request_key',key4));
 if response->'requests'->0->>'status'<>'cancelled' then
  raise exception 'guest cancellation failed'; end if;
 -- Cashier can reject, and a rejected request cannot be approved afterwards.
 response:=public.pronto_restaurant_guest_reward_request(slug2,repeat('a',64),'request',
  jsonb_build_object('request_key',key5,'reward_id',reward));
 response:=public.pronto_restaurant_loyalty_reward_decision(b,f,'queue','{}'::jsonb);
 if jsonb_array_length(response->'pending')<>1 then
  raise exception 'unexpected staff request count'; end if;
 request_id:=(response->'pending'->0->>'id')::uuid;
 perform public.pronto_restaurant_loyalty_reward_decision(b,f,'reject',
  jsonb_build_object('request_id',request_id));
 response:=public.pronto_restaurant_guest_reward_request(slug2,repeat('a',64),'list','{}'::jsonb);
 if response->'requests'->0->>'status'<>'rejected' then
  raise exception 'guest did not see rejection'; end if;
 begin
  perform public.pronto_restaurant_loyalty_reward_decision(b,f,'approve',
   jsonb_build_object('request_id',request_id));
  raise exception 'allowed approval of rejected request';
 exception when others then
  if SQLSTATE <> '40001' then raise; end if;
 end;
 -- An unauthorised staff role must not consult other guests' requests.
 perform set_config('pronto.test_role','kitchen',true);
 begin
  perform public.pronto_restaurant_loyalty_reward_decision(b,f,'queue','{}'::jsonb);
  raise exception 'kitchen accessed rewards queue';
 exception when others then
  if SQLSTATE <> '42501' then raise; end if;
 end;
 perform set_config('pronto.test_role','owner',true);
 -- A completely cancelled visit must free its approved hold immediately,
 -- without ever creating a consumption entry.
 insert into pronto_private.restaurant_tabs(id,business_id,branch_id,table_id)
 values(tab3,b,f,gen_random_uuid());
 insert into pronto_private.restaurant_table_qr(table_id,business_id,branch_id,slug)
 select t.table_id,b,f,slug3 from pronto_private.restaurant_tabs t where t.id=tab3;
 insert into pronto_private.restaurant_guest_sessions
 (id,business_id,branch_id,table_id,tab_id,qr_slug,token_hash,credential_rotated,reference,status,expires_at)
 select guest3,b,f,t.table_id,tab3,slug3,extensions.digest(repeat('c',64),'sha256'),
 true,'AAA33333','authorized',now()+interval '1 hour'
 from pronto_private.restaurant_tabs t where t.id=tab3;
 insert into pronto_private.restaurant_guest_profiles(session_id,name,phone)
 values(guest3,'Cliente Fidelizado','+258841234567');
 perform public.pronto_restaurant_loyalty(b,f,'verify',
  jsonb_build_object('session_id',guest3,'present',true));
 response:=public.pronto_restaurant_guest_reward_request(slug3,repeat('c',64),'request',
  jsonb_build_object('request_key',key7,'reward_id',reward));
 response:=public.pronto_restaurant_loyalty_reward_decision(b,f,'queue','{}'::jsonb);
 if jsonb_array_length(response->'pending')<>1 then
  raise exception 'cancel test had unexpected pending count'; end if;
 request_id:=(response->'pending'->0->>'id')::uuid;
 perform public.pronto_restaurant_loyalty_reward_decision(b,f,'approve',
  jsonb_build_object('request_id',request_id));
 update pronto_private.restaurant_tabs set state='cancelled' where id=tab3;
 if (select status from pronto_private.loyalty_redemptions
  where business_id=b and request_key=key7)<>'released' then
  raise exception 'cancelled tab retained its reserved points'; end if;
 if (select coalesce(sum(points_delta),0) from pronto_private.loyalty_ledger
  where business_id=b and member_id=member)<>5 then
  raise exception 'cancelled tab changed posted points'; end if;
 -- The released hold restores availability for the checkout test below.
 response:=public.pronto_restaurant_loyalty_reservation(b,f,'reserve',
  jsonb_build_object('request_key',key1,'tab_id',tab2,'reward_id',reward));
 if response->>'status'<>'reserved' or response->>'remaining_points'<>'2' then
  raise exception 'reservation did not hold 3 points'; end if;
 select q.slug into slug2 from pronto_private.restaurant_table_qr q
 join pronto_private.restaurant_tabs t on t.table_id=q.table_id where t.id=tab2;
 response2:=public.pronto_restaurant_guest_loyalty(slug2,repeat('a',64),'snapshot','{}'::jsonb);
 if response2->>'points'<>'2' or response2->>'reserved'<>'3' then
  raise exception 'client balance did not subtract reserved points'; end if;
 response2:=public.pronto_restaurant_loyalty_reservation(b,f,'reserve',
  jsonb_build_object('request_key',key1,'tab_id',tab2,'reward_id',reward));
 if response2->>'duplicate'<>'true' then raise exception 'idempotency broken'; end if;
 begin
  perform public.pronto_restaurant_loyalty_reservation(b,f,'reserve',
   jsonb_build_object('request_key',key2,'tab_id',tab2,'reward_id',reward));
  raise exception 'allowed overspending';
 exception when others then
  if SQLSTATE <> '22023' then raise; end if;
 end;
 response:=public.pronto_restaurant_loyalty_reservation(b,f,'release',
  jsonb_build_object('request_key',key1));
 if response->>'status'<>'released' then raise exception 'release failed'; end if;
 response:=public.pronto_restaurant_loyalty_reservation(b,f,'reserve',
  jsonb_build_object('request_key',key2,'tab_id',tab2,'reward_id',reward));
 if response->>'status'<>'reserved' then raise exception 're-reserve failed'; end if;
 response:=public.pronto_restaurant_loyalty_reservation(b,f,'fulfill',
  jsonb_build_object('request_key',key2,'confirmed',true));
 if response->>'fulfilled'<>'true' then raise exception 'benefit fulfillment failed'; end if;
 response:=public.pronto_restaurant_guest_reward_request(slug2,repeat('a',64),'request',
  jsonb_build_object('request_key',key6,'reward_id',reward));
 if response->'requests'->0->>'status'<>'pending' then
  raise exception 'pending request not recorded before payment'; end if;
 update pronto_private.restaurant_tabs set state='paid',closed_at=now(),sale_id=sale2 where id=tab2;
 if (select status from pronto_private.loyalty_reward_requests
  where business_id=b and request_key=key6)<>'cancelled' then
  raise exception 'pending reward request survived paid tab'; end if;
 if (select count(*) from pronto_private.loyalty_ledger
  where business_id=b and kind='consume')<>1 then raise exception 'did not consume on payment'; end if;
 if (select coalesce(sum(points_delta),0) from pronto_private.loyalty_ledger
  where business_id=b and member_id=member)<>7 then raise exception 'balance after redemption wrong'; end if;
 if (select status from pronto_private.loyalty_redemptions
  where business_id=b and request_key=key2)<>'consumed' then
  raise exception 'reservation not finalised'; end if;
 response:=public.pronto_restaurant_loyalty_reservation(b,f,'lookup',
  jsonb_build_object('request_key',key2));
 if response->>'status'<>'consumed' then raise exception 'lost response lookup'; end if;
 response:=public.pronto_restaurant_loyalty_reservation(b,f,'release',
  jsonb_build_object('request_key',key2));
 if response->>'status'<>'consumed' then raise exception 'consumed points released'; end if;
 -- Refund the source grant, keeping the spent redemption immutable.
 insert into public.pronto_return_headers(id,business_id,sale_id,amount_cents)
 values(gen_random_uuid(),b,sale1,450);
 if (select coalesce(sum(points_delta),0) from pronto_private.loyalty_ledger
  where business_id=b and member_id=member)<>2 then
   raise exception 'refund debt reconciliation'; end if;
end $$;
rollback;
