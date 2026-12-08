-- Run after all migrations in a disposable database, or within a transaction
-- containing the pending migration. All invented fixtures and audit rows roll back.
begin;
do $test$
declare
 owner_id uuid:=gen_random_uuid(); cashier_id uuid:=gen_random_uuid(); kitchen_id uuid:=gen_random_uuid();
 foreign_owner uuid:=gen_random_uuid(); company uuid; other_company uuid; plan uuid;
 branch_a uuid; branch_b uuid; foreign_branch uuid;
 product uuid; cash_session uuid; payment uuid:=gen_random_uuid(); item uuid:=gen_random_uuid(); sale uuid;
 table_a uuid:=gen_random_uuid(); table_b uuid:=gen_random_uuid(); foreign_table uuid:=gen_random_uuid();
 slug_a uuid; slug_b uuid; slug_foreign uuid; rotated_slug uuid; tab uuid;
 session_a uuid; session_b uuid; session_c uuid; temporary_session uuid;
 secret_a text:=repeat('a',64); secret_b text:=repeat('b',64); secret_c text:=repeat('c',64);
 rotated_secret text:=repeat('d',64); result jsonb; original jsonb;
begin
 insert into auth.users(id,email,is_anonymous) values
  (owner_id,owner_id||'@example.test',false),(cashier_id,cashier_id||'@example.test',false),
  (kitchen_id,kitchen_id||'@example.test',false),(foreign_owner,foreign_owner||'@example.test',false);
 insert into public.pronto_businesses(name,business_type) values('Phase04 fixture A','restaurant') returning id into company;
 insert into public.pronto_businesses(name,business_type) values('Phase04 fixture B','restaurant') returning id into other_company;
 insert into public.pronto_branches(business_id,name) values(company,'A') returning id into branch_a;
 insert into public.pronto_branches(business_id,name) values(company,'B') returning id into branch_b;
 insert into public.pronto_branches(business_id,name) values(other_company,'Foreign') returning id into foreign_branch;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Phase04 '||owner_id,0,2) returning id into plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values
  (company,plan,now()+interval '1 day'),(other_company,plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values
  (company,owner_id,'owner',null),(company,cashier_id,'cashier',array[branch_a]),
  (company,kitchen_id,'kitchen',array[branch_a]),(other_company,foreign_owner,'owner',null);
 insert into pronto_private.restaurant_entitlements(business_id,branch_id,status,modality,starts_at,ends_at,revision,updated_by) values
  (company,branch_a,'active','commercial',now()-interval '1 minute',now()+interval '1 day',1,owner_id),
  (company,branch_b,'active','commercial',now()-interval '1 minute',now()+interval '1 day',1,owner_id),
  (other_company,foreign_branch,'active','commercial',now()-interval '1 minute',now()+interval '1 day',1,foreign_owner);
 insert into pronto_private.restaurant_tables(id,business_id,branch_id,name) values
  (table_a,company,branch_a,'Mesa A'),(table_b,company,branch_b,'Mesa B'),(foreign_table,other_company,foreign_branch,'Mesa Foreign');
 perform set_config('request.method','POST',true);
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 original:=public.pronto_restaurant_table_qr(company,branch_a,'ensure');
 slug_a:=(original#>>'{tables,0,slug}')::uuid;
 if slug_a is null or original<>public.pronto_restaurant_table_qr(company,branch_a,'ensure') then
  raise exception 'qr_not_permanent_or_ensure_not_idempotent'; end if;
 slug_b:=(public.pronto_restaurant_table_qr(company,branch_b,'ensure')#>>'{tables,0,slug}')::uuid;
 begin
  perform public.pronto_restaurant_table_qr(company,branch_a,'ensure',table_b);
  raise exception 'foreign_branch_table_accepted';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',foreign_owner::text,true);
 slug_foreign:=(public.pronto_restaurant_table_qr(other_company,foreign_branch,'ensure')#>>'{tables,0,slug}')::uuid;

 -- Actual anon role has no staff RPC or table privileges. QR lookup is read-only.
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 result:=public.pronto_public_restaurant_table(slug_a);
 if result->>'table_name'<>'Mesa A' or result ?| array['business_id','branch_id','tab_id','sessions','occupied'] then
  raise exception 'public_table_discloses_private_state'; end if;
 if public.pronto_public_restaurant_table(gen_random_uuid()) is not null then raise exception 'unknown_qr'; end if;
 begin
  perform public.pronto_restaurant_guest_queue(company,branch_a);
  raise exception 'anon_read_queue';
 exception when insufficient_privilege then null; end;
 begin
  perform count(*) from pronto_private.restaurant_guest_sessions;
  raise exception 'anon_direct_sessions';
 exception when insufficient_privilege then null; end;
 perform set_config('request.method','GET',true);
 begin
  perform public.pronto_restaurant_guest(slug_a,secret_a,'request');
  raise exception 'get_created_request';
 exception when invalid_parameter_value then
  if sqlerrm<>'restaurant_post_required' then raise; end if;
 end;
 perform set_config('request.method','POST',true);
 original:=public.pronto_restaurant_guest(slug_a,secret_a,'request',null,'Android / Chrome');
 session_a:=(original->>'id')::uuid;
 if original->>'status'<>'pending' or original->>'digital_enabled'<>'false' or original->>'can_claim'<>'false'
  or original<>public.pronto_restaurant_guest(slug_a,secret_a,'request',null,'Android / Chrome') then
  raise exception 'pending_or_duplicate_request'; end if;
 session_b:=(public.pronto_restaurant_guest(slug_a,secret_b,'request',null,'iPhone / Safari')->>'id')::uuid;
 session_c:=(public.pronto_restaurant_guest(slug_a,secret_c,'request')->>'id')::uuid;
 if public.pronto_restaurant_guest(slug_b,secret_a,'status') is not null
  or public.pronto_restaurant_guest(slug_a,repeat('f',64),'status') is not null then raise exception 'cross_device_or_table_read'; end if;
 if (public.pronto_restaurant_guest(slug_a,secret_b,'claim',repeat('e',64))->>'status')<>'pending' then
  raise exception 'guest_self_authorized'; end if;
 reset role;
 if exists(select 1 from pronto_private.restaurant_tabs where business_id=company) then raise exception 'scan_occupied_table'; end if;
 if (select count(*) from pronto_private.restaurant_guest_sessions where table_id=table_a)<>3 then
  raise exception 'duplicate_created'; end if;

 -- Kitchen and foreign branch/company operators cannot authorize the device.
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',kitchen_id::text,true);
 begin
  perform public.pronto_restaurant_guest_queue(company,branch_a);
  raise exception 'kitchen_read_counter';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 begin
  perform public.pronto_restaurant_guest_queue(company,branch_b);
  raise exception 'cashier_cross_branch';
 exception when insufficient_privilege then null; end;
 begin
  perform public.pronto_restaurant_table_qr(company,branch_a,'rotate',table_a,1);
  raise exception 'cashier_rotated';
 exception when insufficient_privilege then null; end;
 perform public.pronto_restaurant_table_qr(company,branch_a,'list');
 begin
  perform public.pronto_restaurant_guest_decide(company,branch_a,session_a,'approve',1,false);
  raise exception 'approval_without_presence';
 exception when invalid_parameter_value then
  if sqlerrm<>'restaurant_presence_required' then raise; end if;
 end;
 perform set_config('request.jwt.claim.sub',foreign_owner::text,true);
 begin
  perform public.pronto_restaurant_guest_decide(other_company,foreign_branch,session_a,'approve',1,true);
  raise exception 'cross_company_decision';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 begin
  perform public.pronto_restaurant_guest_decide(company,branch_b,session_a,'approve',1,true);
  raise exception 'owner_cross_branch_session';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 result:=public.pronto_restaurant_guest_queue(company,branch_a);
 if result->>'pending_count'<>'3' or result::text ~ 'token_hash|p_secret|customer_label|phone' then
  raise exception 'queue_count_or_secret_leak'; end if;
 original:=public.pronto_restaurant_guest_decide(company,branch_a,session_a,'approve',1,true);
 tab:=(original->>'tab_id')::uuid;
 if tab is null or original->>'status'<>'authorized' or original->>'can_claim'<>'true'
  or original->>'digital_enabled'<>'false' then raise exception 'approval_not_bound_or_rotated'; end if;
 if (public.pronto_restaurant_guest_decide(company,branch_a,session_a,'approve',1,true)->>'tab_id')::uuid<>tab then
  raise exception 'duplicate_approval_new_tab'; end if;
 begin
  perform public.pronto_restaurant_guest_decide(company,branch_a,session_a,'revoke',1,false,'Cliente saiu');
  raise exception 'stale_decision_accepted';
 exception when serialization_failure then null; end;

 -- Successful credential exchange, loss-of-response recovery, old-token denial.
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 if (public.pronto_restaurant_guest(slug_a,secret_b,'status')->>'status')<>'pending' then
  raise exception 'second_device_implicitly_authorized'; end if;
 original:=public.pronto_restaurant_guest(slug_a,secret_a,'claim',rotated_secret);
 if original->>'status'<>'authorized' or original->>'credential_rotated'<>'true' or original->>'digital_enabled'<>'true'
  or original->>'can_claim'<>'false' then raise exception 'claim_not_rotated'; end if;
 if public.pronto_restaurant_guest(slug_a,secret_a,'status') is not null then raise exception 'old_token_accepted'; end if;
 if original<>public.pronto_restaurant_guest(slug_a,secret_a,'claim',rotated_secret)
  or original<>public.pronto_restaurant_guest(slug_a,rotated_secret,'status') then raise exception 'claim_response_loss'; end if;
 reset role;
 if exists(select 1 from pronto_private.restaurant_guest_sessions where table_id=table_a and octet_length(token_hash)<>32)
  or (select count(*) from pronto_private.restaurant_tabs where table_id=table_a and state='open')<>1 then
  raise exception 'hash_or_single_tab'; end if;

 -- Expired Premium blocks new capabilities, preserving existing read-only state
 -- and staff revocation. It never silently re-enables the session.
 update pronto_private.restaurant_entitlements set status='suspended' where business_id=company and branch_id=branch_a;
 set local role anon;
 result:=public.pronto_restaurant_guest(slug_a,rotated_secret,'status');
 if result->>'status'<>'authorized' or result->>'digital_enabled'<>'false' then raise exception 'premium_digital_gate'; end if;
 begin
  perform public.pronto_restaurant_guest(slug_a,repeat('1',64),'request');
  raise exception 'suspended_new_request';
 exception when insufficient_privilege then null; end;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 begin
  perform public.pronto_restaurant_guest_decide(company,branch_a,session_b,'approve',1,true);
  raise exception 'suspended_approval';
 exception when insufficient_privilege then null; end;
 result:=public.pronto_restaurant_guest_decide(company,branch_a,session_b,'reject',1,false,'Não está presente');
 if result->>'status'<>'rejected' then raise exception 'suspended_rejection'; end if;
 reset role;
 update pronto_private.restaurant_entitlements set status='active' where business_id=company and branch_id=branch_a;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 -- Approval of a second physically checked device reuses the same tab.
 result:=public.pronto_restaurant_guest_decide(company,branch_a,session_c,'approve',1,true);
 if (result->>'tab_id')::uuid<>tab then raise exception 'second_device_duplicate_tab'; end if;
 result:=public.pronto_restaurant_guest_decide(company,branch_a,session_c,'block',2,false,'Dispositivo bloqueado');
 if result->>'status'<>'blocked' then raise exception 'block_failed'; end if;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 if (public.pronto_restaurant_guest(slug_a,secret_c,'claim',repeat('2',64))->>'status')<>'blocked' then
  raise exception 'blocked_session_claimed'; end if;
 temporary_session:=(public.pronto_restaurant_guest(slug_a,repeat('3',64),'request')->>'id')::uuid;
 reset role;
 update pronto_private.restaurant_guest_sessions set created_at=now()-interval '6 minutes',expires_at=now()-interval '1 minute'
  where id=temporary_session;
 set local role anon;
 if (public.pronto_restaurant_guest(slug_a,repeat('3',64),'status')->>'status')<>'expired' then raise exception 'expiry_failed'; end if;
 temporary_session:=(public.pronto_restaurant_guest(slug_a,repeat('9',64),'request')->>'id')::uuid;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 perform public.pronto_restaurant_guest_decide(company,branch_a,temporary_session,'approve',1,true);
 original:=public.pronto_restaurant_guest_decide(company,branch_a,temporary_session,'revoke',2,false,'Cliente saiu');
 if original->>'status'<>'revoked' or original<>public.pronto_restaurant_guest_decide(company,branch_a,temporary_session,'revoke',2,false,'Cliente saiu') then
  raise exception 'revocation_not_idempotent'; end if;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 if (public.pronto_restaurant_guest(slug_a,repeat('9',64),'status')->>'status')<>'revoked'
  or (public.pronto_restaurant_guest(slug_a,rotated_secret,'status')->>'status')<>'authorized' then
  raise exception 'individual_revocation_scope'; end if;
 session_b:=(public.pronto_restaurant_guest(slug_a,repeat('4',64),'request')->>'id')::uuid;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 -- The normal cancellation RPC triggers revocation for all devices in occupancy.
 perform public.pronto_restaurant_action('tab_cancel',jsonb_build_object('business_id',company,'branch_id',branch_a,'tab_id',tab));
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 if (public.pronto_restaurant_guest(slug_a,rotated_secret,'status')->>'status')<>'closed'
  or (public.pronto_restaurant_guest(slug_a,repeat('4',64),'status')->>'status')<>'closed' then
  raise exception 'closure_failed_to_revoke_authorized_and_pending'; end if;
 if (public.pronto_restaurant_guest(slug_a,rotated_secret,'status')->>'digital_enabled')<>'false' then
  raise exception 'closed_still_enabled'; end if;
 if (public.pronto_restaurant_guest(slug_a,repeat('0',64),'request')->>'status')<>'pending' then
  raise exception 'new_occupancy_cannot_request'; end if;
 reset role;
 if exists(select 1 from pronto_private.restaurant_tabs where table_id=table_a and state='open') then
  raise exception 'new_scan_reopened_tab'; end if;

 -- The normal paid sale path also closes access; a payment retry is one sale.
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock)
  values(company,branch_a,'PHASE04','Água de teste',100,2) returning id into product;
 insert into public.pronto_batches(business_id,product_id,lot_number,qty)
  values(company,product,'PHASE04',2);
 set local role anon;
 temporary_session:=(public.pronto_restaurant_guest(slug_a,repeat('0',64),'status')->>'id')::uuid;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 tab:=(public.pronto_restaurant_guest_decide(company,branch_a,temporary_session,'approve',1,true)->>'tab_id')::uuid;
 perform public.pronto_restaurant_action('item_add',jsonb_build_object('business_id',company,'branch_id',branch_a,
  'tab_id',tab,'product_id',product,'quantity','1','send_to_kitchen',false,'operation_id',item));
 perform public.pronto_restaurant_action('counter_deliver',jsonb_build_object('business_id',company,'branch_id',branch_a,
  'tab_id',tab,'item_id',item));
 cash_session:=(public.pronto_cash_control('open',jsonb_build_object('business_id',company,'branch_id',branch_a,
  'device_id','Phase04 rollback','opening_cash_cents',0))->>'session_id')::uuid;
 original:=jsonb_build_object('business_id',company,'branch_id',branch_a,'tab_id',tab,'operation_id',payment,
  'method','cash','cash_received_cents',100,'expected_total_cents',100,'session_id',cash_session);
 original:=original||jsonb_build_object('quote_fingerprint',public.pronto_restaurant_checkout(company,branch_a,tab,'quote')->>'fingerprint');
 sale:=(public.pronto_restaurant_action('tab_pay',original)->>'sale_id')::uuid;
 if sale is null or (public.pronto_restaurant_action('tab_pay',original)->>'sale_id')::uuid<>sale then
  raise exception 'payment_retry_duplicated'; end if;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 if public.pronto_restaurant_guest(slug_a,repeat('0',64),'status')->>'status'<>'closed' then
  raise exception 'paid_occupancy_session_survived'; end if;
 perform public.pronto_restaurant_guest(slug_a,repeat('5',64),'request');
 reset role;
 if (select count(*) from public.pronto_sales where business_id=company)<>1 then raise exception 'duplicate_fiscal_sale'; end if;

 -- QR rotation is revision protected; copied old QR no longer resolves.
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 result:=public.pronto_restaurant_table_qr(company,branch_a,'rotate',table_a,1);
 rotated_slug:=(result#>>'{tables,0,slug}')::uuid;
 if rotated_slug=slug_a or result#>>'{tables,0,revision}'<>'2' then raise exception 'qr_not_rotated'; end if;
 begin
  perform public.pronto_restaurant_table_qr(company,branch_a,'rotate',table_a,1);
  raise exception 'duplicate_rotation_accepted';
 exception when serialization_failure then null; end;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 if public.pronto_public_restaurant_table(slug_a) is not null
  or (public.pronto_restaurant_guest(slug_a,repeat('5',64),'status')->>'status')<>'revoked' then
  raise exception 'old_qr_or_session_survived_rotation'; end if;
 -- Table and branch limits remain effective with new tokens or fake device names.
 for i in 1..12 loop
  perform public.pronto_restaurant_guest(rotated_slug,lpad(to_hex(i),64,'0'),'request',null,'Untrusted browser label');
 end loop;
 begin
  perform public.pronto_restaurant_guest(rotated_slug,repeat('6',64),'request');
  raise exception 'pending_rate_limit_bypassed';
 exception when raise_exception then
  if sqlerrm<>'restaurant_guest_rate_limited' then raise; end if;
 end;
 reset role;
 begin
  insert into pronto_private.restaurant_guest_sessions(business_id,branch_id,table_id,qr_slug,token_hash,reference)
   values(other_company,foreign_branch,table_a,slug_foreign,extensions.digest(repeat('7',64),'sha256'),'ABCDEF00');
  raise exception 'cross_scope_foreign_key_missing';
 exception when foreign_key_violation then null; end;
 if exists(select 1 from public.pronto_audit_events where business_id=company
  and (payload::text like '%'||secret_a||'%' or payload::text ~ 'token_hash|p_secret')) then raise exception 'audit_secret_leak'; end if;
 if not exists(select 1 from public.pronto_audit_events where business_id=company and event='restaurant.access_occupancy_closed') then
  raise exception 'closure_audit_missing'; end if;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 result:=public.pronto_restaurant_table_qr(company,branch_a,'disable',table_a,2);
 if result#>>'{tables,0,active}'<>'false' then raise exception 'qr_disable_failed'; end if;
 if public.pronto_restaurant_table_qr(company,branch_a,'ensure')#>>'{tables,0,active}'<>'false' then
  raise exception 'ensure_reactivated_qr'; end if;
 set local role anon;
 if public.pronto_public_restaurant_table(rotated_slug) is not null then raise exception 'disabled_qr_public'; end if;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 result:=public.pronto_restaurant_table_qr(company,branch_a,'enable',table_a,3);
 if (result#>>'{tables,0,slug}')::uuid<>rotated_slug then raise exception 'enable_changed_permanent_qr'; end if;
 reset role;
 update public.pronto_branches set active=false where id=branch_a;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 if public.pronto_public_restaurant_table(rotated_slug) is not null then raise exception 'inactive_branch_public'; end if;
 begin
  perform public.pronto_restaurant_guest(rotated_slug,repeat('8',64),'request');
  raise exception 'inactive_branch_request';
 exception when insufficient_privilege then null; end;
 raise notice 'Phase04: permanent QR, anon roles, POST, idempotency, presence, tenant/branch/device isolation, rotation, expiry, premium, closure, rate limits and audit passed';
end
$test$;
select 'phase04 QR/session authorization and isolation assertions passed' as result;
rollback;
