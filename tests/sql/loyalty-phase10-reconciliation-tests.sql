-- Isolated PostgreSQL fixture only; all changes rolled back.
begin;
set local request.method='POST';
select set_config('pronto.test_uid','11111111-1111-4111-8111-111111111111',true);
select set_config('pronto.test_role','owner',true);
do $test$
declare b uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; f uuid:='aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb';
 m uuid; old_tab uuid:=gen_random_uuid(); sale uuid:=gen_random_uuid(); v uuid; rule_id uuid;
 old_tab2 uuid:=gen_random_uuid(); sale2 uuid:=gen_random_uuid();
 t uuid:=gen_random_uuid(); tbl uuid:=gen_random_uuid(); slug uuid:=gen_random_uuid();
 g1 uuid:=gen_random_uuid(); g2 uuid:=gen_random_uuid(); r uuid:=gen_random_uuid(); campaign uuid;
 r2 uuid:=gen_random_uuid(); r3 uuid:=gen_random_uuid(); r4 uuid:=gen_random_uuid();
 k1 uuid:=gen_random_uuid(); k2 uuid:=gen_random_uuid(); k3 uuid:=gen_random_uuid();
 k4 uuid:=gen_random_uuid(); k5 uuid:=gen_random_uuid(); k6 uuid:=gen_random_uuid(); k7 uuid:=gen_random_uuid();
 req uuid; resp jsonb; hold uuid;
begin
 perform public.pronto_restaurant_loyalty(b,f,'configure','{"enabled":true}');
 perform public.pronto_restaurant_loyalty(b,f,'rule','{"kind":"visit","points":20,"min_spend_cents":100,"visits_required":1,"window_days":30,"priority":0}');
 select id into rule_id from pronto_private.loyalty_rule_versions where business_id=b;
 insert into pronto_private.restaurant_tabs(id,business_id,branch_id,table_id) values(t,b,f,tbl),(old_tab,b,f,gen_random_uuid());
 insert into pronto_private.restaurant_table_qr(table_id,business_id,branch_id,slug) values(tbl,b,f,slug);
 insert into pronto_private.restaurant_guest_sessions(id,business_id,branch_id,table_id,tab_id,qr_slug,token_hash,credential_rotated,reference,status,expires_at)
 values(g1,b,f,tbl,t,slug,extensions.digest(repeat('a',64),'sha256'),true,'AAAABBBB','authorized',now()+interval '1 hour'),
 (g2,b,f,tbl,t,slug,extensions.digest(repeat('b',64),'sha256'),true,'AAAACCCC','authorized',now()+interval '1 hour');
 insert into pronto_private.restaurant_guest_profiles(session_id,name,phone) values(g1,'Fixture','+258841234561'),(g2,'Fixture','+258841234561');
 perform public.pronto_restaurant_loyalty(b,f,'verify',jsonb_build_object('session_id',g1,'present',true));
 perform public.pronto_restaurant_loyalty(b,f,'verify',jsonb_build_object('session_id',g2,'present',true));
 select member_id into m from pronto_private.loyalty_verified_sessions where session_id=g1;
 insert into public.pronto_sales(id,business_id,branch_id,status,total_cents) values(sale,b,f,'completed',1000);
 insert into pronto_private.loyalty_visits(business_id,branch_id,member_id,tab_id,sale_id,paid_at,eligible_cents)
 values(b,f,m,old_tab,sale,now(),1000) returning id into v;
 insert into pronto_private.loyalty_ledger(business_id,member_id,kind,points_delta,rule_version_id,completed_visit_id,source_visits)
 values(b,m,'grant',20,rule_id,v,array[v]);
 insert into pronto_private.loyalty_rewards(id,business_id,branch_id,name,kind,points_cost,enabled) values(r,b,f,'Benefit fixture','benefit',5,true),
 (r2,b,f,'Benefit two','benefit',5,true),(r3,b,f,'Benefit three','benefit',5,true),(r4,b,f,'Benefit four','benefit',5,true);
 perform public.pronto_restaurant_guest_reward_request(slug,repeat('a',64),'request',jsonb_build_object('request_key',k1,'reward_id',r));
 begin
  perform public.pronto_restaurant_guest_reward_request(slug,repeat('b',64),'request',jsonb_build_object('request_key',k4,'reward_id',r));
  raise exception 'other device duplicated pending reward';
 exception when invalid_parameter_value then if sqlerrm<>'loyalty_reward_already_pending' then raise; end if; end;
 perform public.pronto_restaurant_guest_reward_request(slug,repeat('a',64),'request',jsonb_build_object('request_key',k2,'reward_id',r2));
 perform public.pronto_restaurant_guest_reward_request(slug,repeat('b',64),'request',jsonb_build_object('request_key',k3,'reward_id',r3));
 begin
  perform public.pronto_restaurant_guest_reward_request(slug,repeat('b',64),'request',jsonb_build_object('request_key',k4,'reward_id',r4));
  raise exception 'second device bypassed pending limit';
 exception when invalid_parameter_value then if sqlerrm<>'loyalty_too_many_requests' then raise; end if; end;
 begin
  perform public.pronto_restaurant_guest_reward_request(slug,repeat('b',64),'cancel',jsonb_build_object('request_key',k1));
  raise exception 'other device cancelled request';
 exception when insufficient_privilege then null; end;
 perform public.pronto_restaurant_guest_reward_request(slug,repeat('a',64),'cancel',jsonb_build_object('request_key',k2));
 begin
  perform public.pronto_restaurant_loyalty_reservation(b,f,'reserve',jsonb_build_object('request_key',k2,'tab_id',t,'reward_id',r2));
  raise exception 'cancelled request reserved';
 exception when insufficient_privilege then if sqlerrm<>'loyalty_request_not_approved' then raise; end if; end;
 select id into req from pronto_private.loyalty_reward_requests where business_id=b and request_key=k1;
 update pronto_private.restaurant_guest_sessions set status='revoked' where id=g1;
 begin
  perform public.pronto_restaurant_loyalty_reward_decision(b,f,'approve',jsonb_build_object('request_id',req));
  raise exception 'revoked request approved through another live device';
 exception when insufficient_privilege then if sqlerrm<>'loyalty_unverified_visit' then raise; end if; end;
 perform public.pronto_restaurant_loyalty_reward_decision(b,f,'reject',jsonb_build_object('request_id',req));
 update pronto_private.restaurant_guest_sessions set status='authorized' where id=g1;
 -- Test campaign eligibility independently of the initial request trigger.
 -- The existing frequency rule requires at least two positive paid visits.
 insert into public.pronto_sales(id,business_id,branch_id,status,total_cents) values(sale2,b,f,'completed',1000);
 insert into pronto_private.restaurant_tabs(id,business_id,branch_id,table_id) values(old_tab2,b,f,gen_random_uuid());
 insert into pronto_private.loyalty_visits(business_id,branch_id,member_id,tab_id,sale_id,paid_at,eligible_cents)
 values(b,f,m,old_tab2,sale2,now()-interval '1 day',1000);
 insert into pronto_private.loyalty_consents(business_id,member_id,purpose,notice_version) values(b,m,'marketing','test');
 perform public.pronto_restaurant_campaigns(b,f,'create',jsonb_build_object('kind','frequency','title','Fixture frequency','reward_id',r,'min_visits',2,'window_days',30));
 select id into campaign from pronto_private.loyalty_campaigns where reward_id=r;
 perform public.pronto_restaurant_campaigns(b,f,'toggle',jsonb_build_object('campaign_id',campaign,'enabled',true));
 if not pronto_private.loyalty_campaign_eligible(campaign,b,f,m) then raise exception 'valid campaign fixture not eligible'; end if;
 perform public.pronto_restaurant_guest_reward_request(slug,repeat('a',64),'request',jsonb_build_object('request_key',k5,'reward_id',r));
 select id into req from pronto_private.loyalty_reward_requests where business_id=b and request_key=k5;
 insert into pronto_private.loyalty_consents(business_id,member_id,purpose,notice_version,revoked_at) values(b,m,'marketing','test',now());
 begin
  perform public.pronto_restaurant_loyalty_reward_decision(b,f,'approve',jsonb_build_object('request_id',req));
  raise exception 'revoked campaign consent approved';
 exception when insufficient_privilege then if sqlerrm<>'loyalty_campaign_not_eligible' then raise; end if; end;
 begin
  perform public.pronto_restaurant_loyalty_reservation(b,f,'reserve',jsonb_build_object('request_key',k6,'tab_id',t,'reward_id',r));
  raise exception 'direct reserve bypassed campaign eligibility';
 exception when insufficient_privilege then if sqlerrm<>'loyalty_campaign_not_eligible' then raise; end if; end;
 insert into pronto_private.loyalty_consents(business_id,member_id,purpose,notice_version) values(b,m,'marketing','test');
 perform public.pronto_restaurant_loyalty_reward_decision(b,f,'approve',jsonb_build_object('request_id',req));
 select redemption_id into hold from pronto_private.loyalty_reward_requests where id=req;
 if hold is null then raise exception 'valid approval failed'; end if;
 update pronto_private.restaurant_guest_sessions set status='revoked' where id=g1;
 begin
  perform public.pronto_restaurant_loyalty_reward_decision(b,f,'fulfill',jsonb_build_object('request_id',req));
  raise exception 'revoked request fulfilled';
 exception when insufficient_privilege then if sqlerrm<>'loyalty_unverified_visit' then raise; end if; end;
 update pronto_private.restaurant_guest_sessions set status='authorized' where id=g1;
 perform public.pronto_restaurant_campaigns(b,f,'toggle',jsonb_build_object('campaign_id',campaign,'enabled',false));
 begin
  perform public.pronto_restaurant_loyalty_reward_decision(b,f,'fulfill',jsonb_build_object('request_id',req));
  raise exception 'disabled campaign fulfilled';
 exception when insufficient_privilege then if sqlerrm<>'loyalty_campaign_not_eligible' then raise; end if; end;
 perform public.pronto_restaurant_campaigns(b,f,'toggle',jsonb_build_object('campaign_id',campaign,'enabled',true));
 perform public.pronto_restaurant_loyalty_reward_decision(b,f,'fulfill',jsonb_build_object('request_id',req));
 perform public.pronto_restaurant_loyalty_reservation(b,f,'release',jsonb_build_object('request_key',k5));
 if not exists(select 1 from public.pronto_audit_events where business_id=b
  and event='restaurant.loyalty_delivered_release_pending_review'
  and payload->>'redemption_id'=hold::text) then
  raise exception 'delivered release not flagged for review'; end if;
 -- New reconciliation: queue, block, permission, reason, idempotence.
 resp:=public.pronto_restaurant_loyalty_review(b,f,'queue','{}');
 if jsonb_array_length(resp->'pending')<>1 or resp->'pending'->0->>'redemption_id'<>hold::text then
  raise exception 'review queue missing delivered release'; end if;
 begin
  perform public.pronto_restaurant_loyalty_reservation(b,f,'reserve',jsonb_build_object('request_key',k7,'tab_id',t,'reward_id',r4));
  raise exception 'unresolved incident permitted another reward';
 exception when insufficient_privilege then if sqlerrm<>'loyalty_review_required' then raise; end if; end;
 perform set_config('pronto.test_role','cashier',true);
 begin
  perform public.pronto_restaurant_loyalty_review(b,f,'accept_exception',jsonb_build_object('redemption_id',hold,'reason','Approved exception for test'));
  raise exception 'cashier resolved incident';
 exception when insufficient_privilege then null; end;
 perform set_config('pronto.test_role','owner',true);
 begin
  perform public.pronto_restaurant_loyalty_review(b,f,'accept_exception',jsonb_build_object('redemption_id',hold,'reason','short'));
  raise exception 'short justification accepted';
 exception when invalid_parameter_value then null; end;
 resp:=public.pronto_restaurant_loyalty_review(b,f,'accept_exception',jsonb_build_object('redemption_id',hold,'reason','Approved exception for test'));
 if resp->>'resolved'<>'true' or resp->>'duplicate'<>'false' then raise exception 'resolution failed'; end if;
 resp:=public.pronto_restaurant_loyalty_review(b,f,'accept_exception',jsonb_build_object('redemption_id',hold,'reason','Approved exception for test'));
 if resp->>'duplicate'<>'true' then raise exception 'resolution not idempotent'; end if;
 resp:=public.pronto_restaurant_loyalty_review(b,f,'queue','{}');
 if jsonb_array_length(resp->'pending')<>0 then raise exception 'resolved incident still pending'; end if;
 if (select count(*) from public.pronto_audit_events where business_id=b and event='restaurant.loyalty_release_exception_accepted' and payload->>'redemption_id'=hold::text)<>1 then raise exception 'resolution audit missing or duplicated'; end if;
 perform public.pronto_restaurant_loyalty_reservation(b,f,'reserve',jsonb_build_object('request_key',k7,'tab_id',t,'reward_id',r4));
 perform public.pronto_restaurant_loyalty_reservation(b,f,'release',jsonb_build_object('request_key',k7));
 if has_function_privilege('anon','public.pronto_restaurant_loyalty_review(uuid,uuid,text,jsonb)','execute') or has_table_privilege('authenticated','pronto_private.loyalty_release_resolutions','SELECT') then raise exception 'review exposed'; end if;


 perform public.pronto_restaurant_campaigns(b,f,'toggle',jsonb_build_object('campaign_id',campaign,'enabled',true));
 update pronto_private.loyalty_visits set eligible_cents=0 where id=v;
 if pronto_private.loyalty_campaign_eligible(campaign,b,f,m) then raise exception 'fully refunded visit counted as eligible'; end if;
 if exists(select 1 from pronto_private.loyalty_redemptions where business_id=b and status='reserved')
 or exists(select 1 from pronto_private.loyalty_ledger where business_id=b and kind='consume')
 or (select coalesce(sum(points_delta),0) from pronto_private.loyalty_ledger where business_id=b and member_id=m)<>20
 then raise exception 'failed attempts altered point balance'; end if;
 if has_function_privilege('anon','pronto_private.loyalty_live_reward_identity(uuid,uuid,uuid,uuid,uuid)','EXECUTE')
 or has_function_privilege('authenticated','pronto_private.loyalty_require_reward_eligible(uuid,uuid,uuid,uuid)','EXECUTE')
 or has_function_privilege('anon','public.pronto_restaurant_loyalty_reservation(uuid,uuid,text,jsonb)','EXECUTE')
 then raise exception 'private reward functions exposed'; end if;
end $test$;
rollback;
