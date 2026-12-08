-- Disposable full schema test, rolls back all synthetic records.
begin;
set local request.method='POST';
do $test$
declare owner_id uuid:=gen_random_uuid(); b uuid; f uuid; f2 uuid; plan uuid;
 t uuid:=gen_random_uuid(); t2 uuid:=gen_random_uuid(); tab_id uuid;
 slug uuid; slug2 uuid; a uuid; other_id uuid; result jsonb; verified_member uuid;
 secret_a text:=repeat('a',64); secret_b text:=repeat('b',64);
 rotated_a text:=repeat('c',64); rotated_b text:=repeat('d',64);
begin
 insert into auth.users(id,email,is_anonymous) values(owner_id,owner_id||'@example.test',false);
 insert into public.pronto_businesses(name,business_type) values('QR security fixture','restaurant') returning id into b;
 insert into public.pronto_branches(business_id,name) values(b,'A') returning id into f;
 insert into public.pronto_branches(business_id,name) values(b,'B') returning id into f2;
 insert into public.pronto_plans(name,price_cents,duration_days) values('QR security '||owner_id,0,2) returning id into plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values(b,plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values(b,owner_id,'owner',null);
 insert into pronto_private.restaurant_entitlements(business_id,branch_id,status,modality,starts_at,ends_at,revision,updated_by)
 values(b,f,'active','commercial',now()-interval '1 minute',now()+interval '1 day',1,owner_id),
 (b,f2,'active','commercial',now()-interval '1 minute',now()+interval '1 day',1,owner_id);
 insert into pronto_private.restaurant_tables(id,business_id,branch_id,name) values(t,b,f,'Mesa A'),(t2,b,f2,'Mesa B');
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform public.pronto_restaurant_loyalty(b,f,'configure','{"enabled":true}');
 slug:=(public.pronto_restaurant_table_qr(b,f,'ensure')#>>'{tables,0,slug}')::uuid;
 slug2:=(public.pronto_restaurant_table_qr(b,f2,'ensure')#>>'{tables,0,slug}')::uuid;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 a:=(public.pronto_restaurant_guest(slug,secret_a,'request')->>'id')::uuid;
 other_id:=(public.pronto_restaurant_guest(slug,secret_b,'request')->>'id')::uuid;
 begin
  perform public.pronto_restaurant_guest_identify(slug,secret_a,'Synthetic A','+258841234561','restaurant-guest-v1',true);
  raise exception 'pending identity accepted';
 exception when insufficient_privilege then null; end;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 tab_id:=(public.pronto_restaurant_guest_decide(b,f,a,'approve',1,true)->>'tab_id')::uuid;
 perform public.pronto_restaurant_guest_decide(b,f,other_id,'approve',1,true);
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 result:=public.pronto_restaurant_guest(slug,secret_a,'claim',rotated_a);
 if result->>'id'<>a::text or result->>'digital_enabled'<>'true' then raise exception 'credential rotation'; end if;
 if public.pronto_restaurant_guest(slug,secret_a,'status') is not null then raise exception 'old secret accepted'; end if;
 if public.pronto_restaurant_guest(slug,secret_a,'claim',rotated_a) is distinct from result then raise exception 'claim recovery failed'; end if;
 begin
  perform public.pronto_restaurant_guest(slug,secret_b,'claim',rotated_a);
  raise exception 'replacement used by another session accepted';
 exception when serialization_failure then if sqlerrm<>'restaurant_guest_claim_conflict' then raise; end if; end;
 result:=public.pronto_restaurant_guest(slug,secret_b,'claim',rotated_b);
 if result->>'id'<>other_id::text then raise exception 'second guest session identity changed'; end if;
 begin
  perform public.pronto_restaurant_guest_identify(slug2,rotated_a,'Synthetic A','+258841234561','restaurant-guest-v1',true);
  raise exception 'cross branch credential accepted';
 exception when insufficient_privilege then null; end;
 perform public.pronto_restaurant_guest_identify(slug,rotated_a,'Synthetic A','+258841234561','restaurant-guest-v1',true);
 perform public.pronto_restaurant_guest_identify(slug,rotated_b,'Synthetic B','+258841234562','restaurant-guest-v1',true);
 if public.pronto_restaurant_guest_loyalty(slug,rotated_a,'snapshot','{}')->>'verified'<>'false' then raise exception 'declared identity trusted'; end if;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 verified_member:=(public.pronto_restaurant_loyalty(b,f,'verify',jsonb_build_object('session_id',a,'present',true))->>'member_id')::uuid;
 begin
  perform public.pronto_restaurant_loyalty(b,f,'verify',jsonb_build_object('session_id',other_id,'present',true));
  raise exception 'different customer linked to already verified tab';
 exception when invalid_parameter_value then if sqlerrm<>'loyalty_shared_visit_requires_review' then raise; end if; end;
 reset role;
 -- Simulate passage beyond the existing 5-second declaration cooldown.
 update pronto_private.restaurant_guest_profiles set updated_at=now()-interval '1 minute' where session_id=a;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 result:=public.pronto_restaurant_guest_identify(slug,rotated_a,'Synthetic A','+258841234561','restaurant-guest-v1',true);
 if result->>'phone'<>'+258841234561' then raise exception 'identical declaration retry rejected'; end if;
 begin
  perform public.pronto_restaurant_guest_identify(slug,rotated_a,'Synthetic A','+258841234599','restaurant-guest-v1',true);
  raise exception 'verified phone changed';
 exception when insufficient_privilege then if sqlerrm<>'restaurant_identity_verified_locked' then raise; end if; end;
 begin
  perform public.pronto_restaurant_guest_identify(slug,rotated_a,'Another name','+258841234561','restaurant-guest-v1',true);
  raise exception 'verified name changed';
 exception when insufficient_privilege then if sqlerrm<>'restaurant_identity_verified_locked' then raise; end if; end;
 if public.pronto_restaurant_guest_loyalty(slug,rotated_a,'consent','{"marketing":true}')->>'marketing_consent'<>'true' then raise exception 'valid consent failed'; end if;
 if public.pronto_restaurant_guest_birthday(slug,rotated_a,'consent','{"enabled":true,"month":12,"day":8}')->>'enabled'<>'true' then raise exception 'valid birthday consent failed'; end if;
 begin
  perform public.pronto_restaurant_guest_birthday(slug,rotated_a,'consent','{}');
  raise exception 'missing birthday consent boolean';
 exception when invalid_parameter_value then null; end;
 begin
  perform public.pronto_restaurant_guest_birthday(slug,rotated_a,'consent','{"enabled":null}');
  raise exception 'null birthday consent boolean';
 exception when invalid_parameter_value then null; end;
 begin
  perform public.pronto_restaurant_guest_loyalty(slug,rotated_a,null,'{}');
  raise exception 'missing loyalty action';
 exception when invalid_parameter_value then null; end;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform public.pronto_restaurant_guest_decide(b,f,a,'revoke',3,false,'Synthetic access revoked');
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 begin
  perform public.pronto_restaurant_guest_loyalty(slug,rotated_a,'consent','{"marketing":false}');
  raise exception 'revoked guest changed consent';
 exception when insufficient_privilege then null; end;
 begin
  perform public.pronto_restaurant_guest_birthday(slug,rotated_a,'consent','{"enabled":false}');
  raise exception 'revoked guest changed birthday';
 exception when insufficient_privilege then null; end;
 reset role;
 if (select phone from pronto_private.restaurant_guest_profiles where session_id=a)<>'+258841234561'
 or not exists(select 1 from pronto_private.loyalty_verified_sessions where session_id=a and member_id=verified_member)
 or exists(select 1 from pronto_private.loyalty_verified_sessions where session_id=other_id)
 or (select count(*) from pronto_private.loyalty_consents where business_id=b and member_id=verified_member and purpose in ('marketing','birthday'))<>2
 then raise exception 'identity or consent state changed unexpectedly'; end if;
 if exists(select 1 from public.pronto_sales where business_id=b) then raise exception 'QR security test created sale'; end if;
 if exists(select 1 from public.pronto_audit_events where business_id=b and (payload::text like '%'||rotated_a||'%' or payload::text like '%+258841234561%')) then raise exception 'secret or phone leaked in audit'; end if;
 if has_table_privilege('anon','pronto_private.restaurant_guest_sessions','SELECT') or
 has_table_privilege('authenticated','pronto_private.restaurant_guest_profiles','SELECT') or
 has_function_privilege('anon','pronto_private.restaurant_order_session(uuid,text,boolean)','EXECUTE') then raise exception 'private session access exposed'; end if;
end $test$;
rollback;
