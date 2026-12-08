-- Synthetic fixtures, transaction rollback, canonical financial engine.
-- Run after restaurant_payment_closure. Never supply operational customer data.
begin;
do $test$
declare
 owner_id uuid:=gen_random_uuid(); cashier_id uuid:=gen_random_uuid(); waiter_id uuid:=gen_random_uuid();
 cook_id uuid:=gen_random_uuid(); outsider_id uuid:=gen_random_uuid();
 company uuid; other_company uuid; branch_a uuid; branch_b uuid; other_branch uuid; plan uuid;
 table_a uuid:=gen_random_uuid(); table_b uuid:=gen_random_uuid(); product_a uuid; product_b uuid;
 tab uuid; next_tab uuid; cash uuid; slug uuid; a uuid; b uuid; expired uuid; revoked uuid; pending uuid; next_session uuid;
 secret_a text:=repeat('a',64); secret_b text:=repeat('b',64); secret_expired text:=repeat('c',64); secret_revoked text:=repeat('d',64);
 item_a uuid:=gen_random_uuid(); item_b uuid:=gen_random_uuid(); next_item uuid:=gen_random_uuid();
 key_a uuid:=gen_random_uuid(); key_b uuid:=gen_random_uuid(); order_id uuid; revision integer; sale uuid;
 r jsonb; q jsonb; old_q jsonb; payment jsonb; replay jsonb; fresh jsonb; content jsonb; x jsonb; identity uuid;
 row_count bigint; paid_at text;
begin
 insert into auth.users(id,email,is_anonymous) values
  (owner_id,owner_id||'@example.test',false),(cashier_id,cashier_id||'@example.test',false),
  (waiter_id,waiter_id||'@example.test',false),(cook_id,cook_id||'@example.test',false),
  (outsider_id,outsider_id||'@example.test',false);
 insert into public.pronto_businesses(name,business_type) values('Phase09 payment fixture','restaurant') returning id into company;
 insert into public.pronto_businesses(name,business_type) values('Phase09 isolated tenant','restaurant') returning id into other_company;
 insert into public.pronto_branches(business_id,name) values(company,'Balcão A') returning id into branch_a;
 insert into public.pronto_branches(business_id,name) values(company,'Balcão B') returning id into branch_b;
 insert into public.pronto_branches(business_id,name) values(other_company,'Outra empresa') returning id into other_branch;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Phase09 '||owner_id,0,2) returning id into plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at)
  values(company,plan,now()+interval '1 day'),(other_company,plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values
  (company,owner_id,'owner',null),(company,cashier_id,'cashier',array[branch_a]),
  (company,waiter_id,'comanda',array[branch_a]),(company,cook_id,'kitchen',array[branch_a]),
  (other_company,outsider_id,'owner',null);
 insert into pronto_private.restaurant_entitlements(business_id,branch_id,status,modality,starts_at,ends_at,revision,updated_by)
  values(company,branch_a,'active','commercial',now()-interval '1 minute',now()+interval '1 day',1,owner_id);
 insert into pronto_private.restaurant_tables(id,business_id,branch_id,name)
  values(table_a,company,branch_a,'Mesa partilhada'),(table_b,company,branch_a,'Outra mesa');
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock)
  values(company,branch_a,'P09-A','Artigo A',1000,20) returning id into product_a;
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock)
  values(company,branch_a,'P09-B','Artigo B',1000,20) returning id into product_b;
 insert into public.pronto_batches(business_id,product_id,lot_number,qty)
  values(company,product_a,'P09-A',20),(company,product_b,'P09-B',20);
 insert into public.pronto_fiscal_settings(business_id,tax_regime,prices_include_vat,effective_from,default_rate_bps,updated_by)
  values(company,'vat_registered',true,(now() at time zone 'Africa/Maputo')::date-1,1600,owner_id);
 perform set_config('request.method','POST',true);
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 content:=jsonb_build_object('title','Fase09','color','#183b32','video','','items',jsonb_build_array(
  jsonb_build_object('product_id',product_a,'category','Refeições','description','','ingredients','','allergens','',
   'minutes',5,'sector','kitchen','available',true,'video','','extras','[]'::jsonb)));
 revision:=(public.pronto_restaurant_menu_save(company,branch_a,0,'publish',content)->>'published_revision')::int;
 r:=public.pronto_restaurant_table_qr(company,branch_a,'ensure');
 select (v->>'slug')::uuid into slug from jsonb_array_elements(r->'tables') v where v->>'table_id'=table_a::text;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 a:=(public.pronto_restaurant_guest(slug,repeat('1',64),'request')->>'id')::uuid;
 b:=(public.pronto_restaurant_guest(slug,repeat('2',64),'request')->>'id')::uuid;
 expired:=(public.pronto_restaurant_guest(slug,repeat('3',64),'request')->>'id')::uuid;
 revoked:=(public.pronto_restaurant_guest(slug,repeat('4',64),'request')->>'id')::uuid;
 pending:=(public.pronto_restaurant_guest(slug,repeat('5',64),'request')->>'id')::uuid;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 tab:=(public.pronto_restaurant_guest_decide(company,branch_a,a,'approve',1,true)->>'tab_id')::uuid;
 perform public.pronto_restaurant_guest_decide(company,branch_a,b,'approve',1,true);
 perform public.pronto_restaurant_guest_decide(company,branch_a,expired,'approve',1,true);
 perform public.pronto_restaurant_guest_decide(company,branch_a,revoked,'approve',1,true);
 cash:=(public.pronto_cash_control('open',jsonb_build_object('business_id',company,'branch_id',branch_a,
  'device_id','Phase09 rollback','opening_cash_cents',0))->>'session_id')::uuid;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 perform public.pronto_restaurant_guest(slug,repeat('1',64),'claim',secret_a);
 perform public.pronto_restaurant_guest(slug,repeat('2',64),'claim',secret_b);
 perform public.pronto_restaurant_guest(slug,repeat('3',64),'claim',secret_expired);
 perform public.pronto_restaurant_guest(slug,repeat('4',64),'claim',secret_revoked);
 perform public.pronto_restaurant_guest_identify(slug,secret_b,'Cliente de teste','+258841234567','restaurant-guest-v1',true);
 begin
  perform public.pronto_restaurant_checkout(company,branch_a,tab,'quote');
  raise exception 'phase09_anon_checkout';
 exception when insufficient_privilege then null; end;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 begin
  perform pronto_private.restaurant_checkout_quote(tab);
  raise exception 'phase09_private_quote_exposed';
 exception when insufficient_privilege then null; end;
 begin
  perform pronto_private.restaurant_payment_result(tab,key_a);
  raise exception 'phase09_private_receipt_exposed';
 exception when insufficient_privilege then null; end;
 foreach identity in array array[waiter_id,cook_id,outsider_id] loop
  perform set_config('request.jwt.claim.sub',identity::text,true);
  begin
   perform public.pronto_restaurant_checkout(company,branch_a,tab,'quote');
   raise exception 'phase09_staff_role_escape';
  exception when insufficient_privilege then null; end;
 end loop;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 begin
  perform public.pronto_restaurant_checkout(company,branch_b,tab,'quote');
  raise exception 'phase09_branch_escape';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 begin
  perform public.pronto_restaurant_checkout(other_company,other_branch,tab,'quote');
  raise exception 'phase09_tenant_escape';
 exception when insufficient_privilege then null; end;
 perform set_config('request.method','GET',true);
 begin
  perform public.pronto_restaurant_checkout(company,branch_a,tab,'quote');
  raise exception 'phase09_get_allowed';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_post_required' then raise; end if; end;
 perform set_config('request.method','POST',true);
 q:=public.pronto_restaurant_checkout(company,branch_a,tab,'quote');
 if q->>'can_pay'<>'false' or q#>>'{blockers,0,code}'<>'restaurant_empty' or q->>'total_cents'<>'0' then
  raise exception 'phase09_empty_bill_chargeable'; end if;
 perform public.pronto_restaurant_action('item_add',jsonb_build_object('business_id',company,'branch_id',branch_a,
  'tab_id',tab,'operation_id',item_a,'product_id',product_a,'quantity','1','send_to_kitchen',false));
 q:=public.pronto_restaurant_checkout(company,branch_a,tab,'quote');
 if q->>'can_pay'<>'false' or not exists(select 1 from jsonb_array_elements(q->'blockers') z where z->>'code'='restaurant_counter_pending') then
  raise exception 'phase09_undelivered_chargeable'; end if;
 perform public.pronto_restaurant_action('counter_deliver',jsonb_build_object('business_id',company,'branch_id',branch_a,'tab_id',tab,'item_id',item_a));
 old_q:=public.pronto_restaurant_checkout(company,branch_a,tab,'quote');
 if old_q->>'can_pay'<>'true' or old_q->>'total_cents'<>'1000'
  or jsonb_typeof(old_q#>'{items,0,quantity}')<>'string' or length(old_q->>'fingerprint')<>64 then
  raise exception 'phase09_quote_contract'; end if;
 -- Equal totals are insufficient: remove A and replace it with equally priced B.
 perform public.pronto_restaurant_action('counter_cancel',jsonb_build_object('business_id',company,'branch_id',branch_a,'tab_id',tab,'item_id',item_a,'reason','Artigo devolvido'));
 perform public.pronto_restaurant_action('counter_review',jsonb_build_object('business_id',company,'branch_id',branch_a,'tab_id',tab,'item_id',item_a,'resolution','returned'));
 perform public.pronto_restaurant_action('item_add',jsonb_build_object('business_id',company,'branch_id',branch_a,
  'tab_id',tab,'operation_id',item_b,'product_id',product_b,'quantity','1','send_to_kitchen',false));
 perform public.pronto_restaurant_action('counter_deliver',jsonb_build_object('business_id',company,'branch_id',branch_a,'tab_id',tab,'item_id',item_b));
 q:=public.pronto_restaurant_checkout(company,branch_a,tab,'quote');
 if q->>'total_cents'<>old_q->>'total_cents' or q->>'fingerprint'=old_q->>'fingerprint' then
  raise exception 'phase09_equal_total_composition_not_bound'; end if;
 payment:=jsonb_build_object('operation_id',key_a,'method','cash','cash_received_cents',1500,
  'expected_total_cents',1000,'session_id',cash,'confirmed',false,'reference','','quote_fingerprint',old_q->>'fingerprint');
 begin
  perform public.pronto_restaurant_checkout(company,branch_a,tab,'pay',payment);
  raise exception 'phase09_stale_quote_paid';
 exception when serialization_failure then if sqlerrm<>'restaurant_quote_changed' then raise; end if; end;
 payment:=payment||jsonb_build_object('quote_fingerprint',q->>'fingerprint');
 begin
  perform public.pronto_restaurant_action('tab_pay',(payment-'quote_fingerprint')||jsonb_build_object('business_id',company,'branch_id',branch_a,'tab_id',tab));
  raise exception 'phase09_legacy_quote_bypass';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_quote_required' then raise; end if; end;
 begin
  perform public.pronto_restaurant_checkout(company,branch_a,tab,'pay',payment-'quote_fingerprint');
  raise exception 'phase09_missing_quote_paid';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_quote_required' then raise; end if; end;
 begin
  perform public.pronto_restaurant_checkout(company,branch_a,tab,'pay',payment||jsonb_build_object('method','mpesa','confirmed',false));
  raise exception 'phase09_unconfirmed_digital_paid';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_payment_required' then raise; end if; end;
 begin
  perform public.pronto_restaurant_checkout(company,branch_a,tab,'pay',payment||jsonb_build_object('cash_received_cents',999));
  raise exception 'phase09_short_cash_paid';
 exception when invalid_parameter_value then if sqlerrm<>'payment_mismatch' then raise; end if; end;
 begin
  perform public.pronto_restaurant_checkout(company,branch_a,tab,'pay',payment||jsonb_build_object('expected_total_cents',999));
  raise exception 'phase09_wrong_total_paid';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_total_changed' then raise; end if; end;
 -- A still-pending QR order must receive an explicit counter decision.
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 order_id:=(public.pronto_restaurant_guest_submit(slug,secret_b,gen_random_uuid(),revision,
  jsonb_build_array(jsonb_build_object('product_id',product_a,'quantity','1','extras','[]'::jsonb,'note','')),1000)->>'id')::uuid;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 fresh:=public.pronto_restaurant_checkout(company,branch_a,tab,'quote');
 if not exists(select 1 from jsonb_array_elements(fresh->'blockers') z where z->>'code'='restaurant_guest_orders_pending') then
  raise exception 'phase09_pending_qr_missing'; end if;
 begin
  perform public.pronto_restaurant_checkout(company,branch_a,tab,'pay',payment);
  raise exception 'phase09_unreviewed_qr_paid';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_guest_orders_pending' then raise; end if; end;
 perform public.pronto_restaurant_guest_order_decide(company,branch_a,order_id,1,gen_random_uuid(),'{}'::integer[],'Cliente desistiu',false);
 -- An existing call and bill are resolved by the same atomic tab lifecycle.
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 perform public.pronto_restaurant_guest_service(slug,secret_a,'request',jsonb_build_object('key',gen_random_uuid(),'kind','waiter'));
 perform public.pronto_restaurant_guest_service(slug,secret_b,'request',jsonb_build_object('key',gen_random_uuid(),'kind','bill','confirmed',true));
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 reset role;
 update pronto_private.restaurant_guest_sessions set created_at=now()-interval '2 hours',expires_at=now()-interval '1 minute' where id=expired;
 update pronto_private.restaurant_guest_sessions set status='revoked',last_decision='revoke',reason='Revisão manual' where id=revoked;
 insert into pronto_private.restaurant_guest_orders(business_id,branch_id,table_id,tab_id,session_id,
  request_key,request_hash,menu_revision,items,total_cents,customer_name,phone,notice_version)
  select business_id,branch_id,table_id,tab_id,expired,gen_random_uuid(),request_hash,menu_revision,
   items,total_cents,'Sessão expirada de teste',phone,notice_version from pronto_private.restaurant_guest_orders where id=order_id;
 if (select count(*) from public.pronto_sales where business_id=company)<>0 or
  (select stock from public.pronto_products where id=product_b)<>20 then raise exception 'phase09_effects_before_payment'; end if;
 set local role authenticated;
 q:=public.pronto_restaurant_checkout(company,branch_a,tab,'quote');
 if q->>'can_pay'<>'true' then raise exception 'phase09_expired_pending_order_blocks_payment'; end if;
 payment:=payment||jsonb_build_object('quote_fingerprint',q->>'fingerprint');
 -- Stock is checked again by the engine; a failed charge cannot close the tab.
 reset role;
 update public.pronto_products set stock=0 where id=product_b;
 set local role authenticated;
 begin
  perform public.pronto_restaurant_checkout(company,branch_a,tab,'pay',payment);
  raise exception 'phase09_missing_stock_paid';
 exception when invalid_parameter_value then if sqlerrm<>'insufficient_stock' then raise; end if; end;
 reset role;
 update public.pronto_products set stock=20 where id=product_b;
 if exists(select 1 from public.pronto_sales where business_id=company)
  or (select state from pronto_private.restaurant_tabs where id=tab)<>'open'
  or (select status from pronto_private.restaurant_guest_sessions where id=a)<>'authorized' then
  raise exception 'phase09_failed_payment_had_effects'; end if;
 set local role authenticated;
 r:=public.pronto_restaurant_checkout(company,branch_a,tab,'lookup',jsonb_build_object('operation_id',key_a));
 if r->>'status'<>'not_found' or r->>'found'<>'false' or r->'result'<>'null'::jsonb then raise exception 'phase09_lookup_before_payment'; end if;
 r:=public.pronto_restaurant_checkout(company,branch_a,tab,'pay',payment);
 sale:=(r->>'sale_id')::uuid; paid_at:=r->>'paid_at';
 if r->>'total_cents'<>'1000' or r->>'change_cents'<>'500' or r->>'duplicate'<>'false'
  or r->>'tab_id'<>tab::text or r->>'operation_id'<>key_a::text or paid_at is null then raise exception 'phase09_payment_contract'; end if;
 replay:=public.pronto_restaurant_checkout(company,branch_a,tab,'pay',payment);
 if replay is distinct from r||jsonb_build_object('duplicate',true) then raise exception 'phase09_payment_replay_changed'; end if;
 foreach x in array array[jsonb_build_object('cash_received_cents',1600),jsonb_build_object('method','mpesa','confirmed',true),
  jsonb_build_object('reference','changed'),jsonb_build_object('quote_fingerprint',repeat('0',64))] loop
  begin
   perform public.pronto_restaurant_checkout(company,branch_a,tab,'pay',payment||x);
   raise exception 'phase09_payload_replay_conflict_missing';
  exception when invalid_parameter_value then if sqlerrm<>'idempotency_conflict' then raise; end if; end;
 end loop;
 r:=public.pronto_restaurant_checkout(company,branch_a,tab,'lookup',jsonb_build_object('operation_id',key_a));
 if r->>'status'<>'paid' or r->>'found'<>'true' or r->'result' is distinct from replay then raise exception 'phase09_lost_response_lookup'; end if;
 r:=public.pronto_restaurant_checkout(company,branch_a,tab,'lookup',jsonb_build_object('operation_id',gen_random_uuid()));
 if r->>'status'<>'paid_elsewhere' or r->'result'<>'null'::jsonb or r->>'found'<>'false' then raise exception 'phase09_other_key_receipt_leak'; end if;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 r:=public.pronto_restaurant_checkout(company,branch_a,tab,'lookup',jsonb_build_object('operation_id',key_a));
 if r->>'status'<>'paid_elsewhere' or r->'result'<>'null'::jsonb then raise exception 'phase09_other_actor_receipt_leak'; end if;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 reset role;
 update public.pronto_products set price_cents=2000 where id=product_b;
 set local role authenticated;
 fresh:=public.pronto_restaurant_checkout(company,branch_a,tab,'quote');
 if fresh->>'state'<>'paid' or fresh->>'total_cents'<>'1000' or fresh->>'can_pay'<>'false'
  or fresh#>>'{items,0,unit_price_cents}'<>'1000' or length(fresh->>'fingerprint')<>64 then
  raise exception 'phase09_paid_quote_uses_current_catalogue'; end if;
 reset role;
 update public.pronto_products set price_cents=1000 where id=product_b;
 if (select count(*) from public.pronto_sales where business_id=company)<>1
  or (select count(*) from public.pronto_payment_allocations where sale_id=sale)<>1
  or (select count(*) from public.pronto_stock_movements where business_id=company and kind='sale')<>1
  or (select stock from public.pronto_products where id=product_a)<>20
  or (select stock from public.pronto_products where id=product_b)<>19
  or (select qty from public.pronto_batches where business_id=company and product_id=product_b)<>19
  or (select count(*) from public.pronto_audit_events where business_id=company and event='restaurant.payment_closed')<>1 then
  raise exception 'phase09_duplicate_financial_effect'; end if;
 if (select count(*) from pronto_private.restaurant_service_requests where tab_id=tab and status='resolved')<>2
  or exists(select 1 from pronto_private.restaurant_guest_sessions where tab_id=tab and status in ('authorized','pending')) then
  raise exception 'phase09_occupancy_not_closed'; end if;
 if not exists(select 1 from public.pronto_sales where id=sale and net_subtotal_cents+vat_amount_cents=total_cents) then
  raise exception 'phase09_fiscal_engine_lost'; end if;
 -- Recovery is independent of the active shift and the last-20 tabs snapshot.
 update public.pronto_cash_sessions set blocked_at=now() where id=cash;
 for row_count in 1..21 loop
  insert into pronto_private.restaurant_tabs(id,business_id,branch_id,customer_label,state,opened_by,closed_at)
   values(gen_random_uuid(),company,branch_a,'Histórico de teste','cancelled',owner_id,now()+interval '1 minute');
 end loop;
 set local role authenticated;
 r:=public.pronto_restaurant_checkout(company,branch_a,tab,'lookup',jsonb_build_object('operation_id',key_a));
 if r->>'status'<>'paid' or r->'result' is distinct from replay then raise exception 'phase09_historic_recovery_failed'; end if;
 fresh:=public.pronto_restaurant_snapshot(company,branch_a);
 if exists(select 1 from jsonb_array_elements(fresh->'tabs') z where z->>'id'=tab::text) then raise exception 'phase09_history_fixture_not_beyond_limit'; end if;
 if exists(select 1 from jsonb_array_elements(fresh->'tables') z where z->>'id'=table_a::text and z->>'occupied'='true') then
  raise exception 'phase09_paid_table_not_free'; end if;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 r:=public.pronto_restaurant_guest(slug,secret_a,'status');
 if r->>'status'<>'closed' or r#>>'{closure,kind}'<>'paid' or r#>>'{closure,closed_at}'<>paid_at
  or r->>'digital_enabled'<>'false' or r->>'can_claim'<>'false'
  or (select count(*) from jsonb_object_keys(r->'closure'))<>2 then raise exception 'phase09_guest_paid_proof'; end if;
 foreach x in array array[to_jsonb(secret_expired),to_jsonb(secret_revoked),to_jsonb(repeat('5',64))] loop
  fresh:=public.pronto_restaurant_guest(slug,x#>>'{}','status');
  if fresh->'closure'<>'null'::jsonb then raise exception 'phase09_guest_invalid_closure_proof'; end if;
 end loop;
 begin
  perform public.pronto_restaurant_guest_service(slug,secret_a,'snapshot');
  raise exception 'phase09_closed_guest_current_account';
 exception when insufficient_privilege then null; end;
 next_session:=(public.pronto_restaurant_guest(slug,repeat('6',64),'request')->>'id')::uuid;
 if public.pronto_restaurant_guest(slug,repeat('6',64),'status')->'closure'<>'null'::jsonb then
  raise exception 'phase09_next_guest_inherited_paid_proof'; end if;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 next_tab:=(public.pronto_restaurant_guest_decide(company,branch_a,next_session,'approve',1,true)->>'tab_id')::uuid;
 if next_tab=tab then raise exception 'phase09_new_visit_reused_paid_tab'; end if;
 -- Reusing the successful key for another tab cannot create another sale.
 perform public.pronto_restaurant_action('item_add',jsonb_build_object('business_id',company,'branch_id',branch_a,
  'tab_id',next_tab,'operation_id',next_item,'product_id',product_b,'quantity','1','send_to_kitchen',false));
 perform public.pronto_restaurant_action('counter_deliver',jsonb_build_object('business_id',company,'branch_id',branch_a,'tab_id',next_tab,'item_id',next_item));
 q:=public.pronto_restaurant_checkout(company,branch_a,next_tab,'quote');
 begin
  perform public.pronto_restaurant_checkout(company,branch_a,next_tab,'pay',payment||jsonb_build_object('quote_fingerprint',q->>'fingerprint'));
  raise exception 'phase09_key_reused_another_tab';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_conflict' then raise; end if; end;
 begin
  perform public.pronto_restaurant_checkout(company,branch_a,next_tab,'lookup',jsonb_build_object('operation_id',key_a));
  raise exception 'phase09_key_lookup_another_tab';
 exception when invalid_parameter_value then if sqlerrm<>'idempotency_conflict' then raise; end if; end;
 reset role;
 update public.pronto_cash_sessions set blocked_at=null where id=cash;
 update pronto_private.restaurant_entitlements set ends_at=now()-interval '1 second',starts_at=now()-interval '1 day' where business_id=company;
 set local role authenticated;
 q:=public.pronto_restaurant_checkout(company,branch_a,next_tab,'quote');
 payment:=payment||jsonb_build_object('operation_id',key_b,'method','mpesa','confirmed',true,
  'cash_received_cents',0,'reference','P09-RECEBIDO','quote_fingerprint',q->>'fingerprint');
 r:=public.pronto_restaurant_checkout(company,branch_a,next_tab,'pay',payment);
 if r->>'method'<>'mpesa' or r->>'change_cents'<>'0' or r->>'duplicate'<>'false' then
  raise exception 'phase09_digital_payment_or_expired_premium'; end if;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 fresh:=public.pronto_restaurant_guest(slug,secret_a,'status');
 if fresh#>>'{closure,closed_at}'<>paid_at or fresh#>>'{closure,kind}'<>'paid' then raise exception 'phase09_old_visit_closure_changed'; end if;
 reset role;
 if (select count(*) from public.pronto_sales where business_id=company)<>2
  or (select stock from public.pronto_products where id=product_b)<>18 then raise exception 'phase09_final_financial_count'; end if;
 -- Cancellation has a distinct proof and never fabricates payment details.
 update pronto_private.restaurant_entitlements set ends_at=now()+interval '1 day' where business_id=company;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 next_session:=(public.pronto_restaurant_guest(slug,repeat('7',64),'request')->>'id')::uuid;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 next_tab:=(public.pronto_restaurant_guest_decide(company,branch_a,next_session,'approve',1,true)->>'tab_id')::uuid;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 perform public.pronto_restaurant_guest(slug,repeat('7',64),'claim',repeat('e',64));
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform public.pronto_restaurant_action('tab_cancel',jsonb_build_object('business_id',company,'branch_id',branch_a,'tab_id',next_tab));
 fresh:=public.pronto_restaurant_checkout(company,branch_a,next_tab,'quote');
 if fresh->>'state'<>'cancelled' or fresh->>'total_cents'<>'0' or fresh->>'can_pay'<>'false' then
  raise exception 'phase09_cancelled_quote'; end if;
 fresh:=public.pronto_restaurant_checkout(company,branch_a,next_tab,'lookup',jsonb_build_object('operation_id',gen_random_uuid()));
 if fresh->>'status'<>'closed' or fresh->>'found'<>'false' or fresh->'result'<>'null'::jsonb then
  raise exception 'phase09_cancelled_lookup'; end if;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 fresh:=public.pronto_restaurant_guest(slug,repeat('e',64),'status');
 if fresh->>'status'<>'closed' or fresh#>>'{closure,kind}'<>'cancelled'
  or (select count(*) from jsonb_object_keys(fresh->'closure'))<>2 then raise exception 'phase09_guest_cancelled_proof'; end if;
 reset role;
end $test$;
rollback;
