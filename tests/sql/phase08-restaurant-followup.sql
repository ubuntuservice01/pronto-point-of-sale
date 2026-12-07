-- Synthetic only; no persistent rows or operational payments. Run after Phase08.
begin;
do $test$
declare
 owner_id uuid:=gen_random_uuid(); cashier_id uuid:=gen_random_uuid(); waiter_id uuid:=gen_random_uuid();
 cook_id uuid:=gen_random_uuid(); outsider_id uuid:=gen_random_uuid(); stock_id uuid:=gen_random_uuid();
 company uuid; other_company uuid; branch_a uuid; branch_b uuid; other_branch uuid; plan uuid;
 table_a uuid:=gen_random_uuid(); table_paid uuid:=gen_random_uuid(); product uuid; tab uuid; paid_tab uuid;
 slug uuid; paid_slug uuid:=gen_random_uuid(); session_a uuid; session_b uuid; session_c uuid; paid_session uuid:=gen_random_uuid();
 secret_a text:=repeat('a',64); secret_b text:=repeat('b',64); secret_c text:=repeat('c',64); secret_paid text:=repeat('d',64);
 key_a uuid:=gen_random_uuid(); key_a_retry uuid:=gen_random_uuid(); key_b uuid:=gen_random_uuid();
 key_ack uuid:=gen_random_uuid(); key_resolve uuid:=gen_random_uuid(); key_bill uuid:=gen_random_uuid();
 key_bill_b uuid:=gen_random_uuid(); key_second_bill uuid:=gen_random_uuid(); key_second_ack uuid:=gen_random_uuid();
 request_a uuid; request_b uuid; waiter_request uuid; bill_request uuid; second_bill uuid; accepted_order uuid:=gen_random_uuid(); accepted_item uuid;
 r jsonb; original_a jsonb; original_ack jsonb; original_bill jsonb; snapshot jsonb; queue jsonb; page jsonb; ids uuid[];
 row_id uuid; row_session uuid; row_key uuid; row_request pronto_private.restaurant_service_requests%rowtype;
 previous_count bigint; previous_audits bigint; rev integer; pending_count bigint; total bigint;
begin
 insert into auth.users(id,email,is_anonymous) values
  (owner_id,owner_id||'@example.test',false),(cashier_id,cashier_id||'@example.test',false),
  (waiter_id,waiter_id||'@example.test',false),(cook_id,cook_id||'@example.test',false),
  (outsider_id,outsider_id||'@example.test',false),(stock_id,stock_id||'@example.test',false);
 insert into public.pronto_businesses(name,business_type) values('Phase08 service fixture','restaurant') returning id into company;
 insert into public.pronto_businesses(name,business_type) values('Phase08 isolated tenant','restaurant') returning id into other_company;
 insert into public.pronto_branches(business_id,name) values(company,'Balcão A') returning id into branch_a;
 insert into public.pronto_branches(business_id,name) values(company,'Balcão B') returning id into branch_b;
 insert into public.pronto_branches(business_id,name) values(other_company,'Other branch') returning id into other_branch;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Phase08 '||owner_id,0,2) returning id into plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values(company,plan,now()+interval '1 day'),(other_company,plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values
  (company,owner_id,'owner',null),(company,cashier_id,'cashier',array[branch_a]),
  (company,waiter_id,'comanda',array[branch_a]),(company,cook_id,'kitchen',array[branch_a]),
  (company,stock_id,'stock',array[branch_a]),(other_company,outsider_id,'owner',null);
 insert into pronto_private.restaurant_entitlements(business_id,branch_id,status,modality,starts_at,ends_at,revision,updated_by)
  values(company,branch_a,'active','commercial',now()-interval '1 minute',now()+interval '1 day',1,owner_id);
 insert into pronto_private.restaurant_tables(id,business_id,branch_id,name) values(table_a,company,branch_a,'Mesa partilhada'),(table_paid,company,branch_a,'Mesa paga');
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock)
  values(company,branch_a,'P08-SERVICE','Artigo convencional',1000,20) returning id into product;
 perform set_config('request.method','POST',true);
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 r:=public.pronto_restaurant_table_qr(company,branch_a,'ensure');
 select (x->>'slug')::uuid into slug from jsonb_array_elements(r->'tables') x where x->>'table_id'=table_a::text;
 if slug is null then raise exception 'phase08_table_qr_missing'; end if;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 session_a:=(public.pronto_restaurant_guest(slug,repeat('1',64),'request')->>'id')::uuid;
 session_b:=(public.pronto_restaurant_guest(slug,repeat('2',64),'request')->>'id')::uuid;
 session_c:=(public.pronto_restaurant_guest(slug,repeat('3',64),'request')->>'id')::uuid;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 tab:=(public.pronto_restaurant_guest_decide(company,branch_a,session_a,'approve',1,true)->>'tab_id')::uuid;
 perform public.pronto_restaurant_guest_decide(company,branch_a,session_b,'approve',1,true);
 perform public.pronto_restaurant_guest_decide(company,branch_a,session_c,'approve',1,true);
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 perform public.pronto_restaurant_guest(slug,repeat('1',64),'claim',secret_a);
 perform public.pronto_restaurant_guest(slug,repeat('2',64),'claim',secret_b);
 perform public.pronto_restaurant_guest(slug,repeat('3',64),'claim',secret_c);
 snapshot:=public.pronto_restaurant_guest_service(slug,secret_a,'snapshot');
 if jsonb_array_length(snapshot->'requests')<>0 or snapshot->>'has_more'<>'false' or snapshot#>>'{bill,requested}'<>'false'
  or snapshot#>>'{bill,can_request}'<>'false' or snapshot->'allowed_kinds' ? 'bill' then raise exception 'phase08_empty_snapshot'; end if;
 begin
  perform public.pronto_restaurant_guest_service(slug,secret_a,'request',jsonb_build_object('key',gen_random_uuid(),'kind','bill','confirmed',true));
  raise exception 'phase08_empty_bill_allowed';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_service_empty' then raise; end if; end;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 perform public.pronto_restaurant_action('item_add',jsonb_build_object('business_id',company,'branch_id',branch_a,
  'tab_id',tab,'operation_id',gen_random_uuid(),'product_id',product,'quantity','1','send_to_kitchen',false));
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 begin
  perform public.pronto_restaurant_guest_service(slug,repeat('0',64),'snapshot');
  raise exception 'phase08_wrong_secret';
 exception when insufficient_privilege then null; end;
 begin
  perform public.pronto_restaurant_guest_service(slug,repeat('1',64),'snapshot');
  raise exception 'phase08_preclaim_secret';
 exception when insufficient_privilege then null; end;
 begin
  perform public.pronto_restaurant_guest_service(gen_random_uuid(),secret_a,'snapshot');
  raise exception 'phase08_wrong_slug';
 exception when insufficient_privilege then null; end;
 perform set_config('request.method','GET',true);
 begin
  perform public.pronto_restaurant_guest_service(slug,secret_a,'request',jsonb_build_object('key',key_a,'kind','assistance'));
  raise exception 'phase08_get_mutation';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_post_required' then raise; end if; end;
 perform set_config('request.method','POST',true);
 begin
  perform public.pronto_restaurant_guest_service(slug,secret_a,'request',jsonb_build_object('key',key_a,'kind','bill','confirmed',true,'total_cents',1));
  raise exception 'phase08_client_controlled_total';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_service_invalid' then raise; end if; end;
 begin
  perform public.pronto_restaurant_guest_service(slug,secret_a,'request',jsonb_build_object('key',key_a,'kind','bill'));
  raise exception 'phase08_bill_without_confirmation';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_service_confirmation_required' then raise; end if; end;
 original_a:=public.pronto_restaurant_guest_service(slug,secret_a,'request',jsonb_build_object('key',key_a,'kind','assistance'));
 request_a:=(original_a#>>'{request,id}')::uuid;
 if original_a#>>'{request,status}'<>'pending' or original_a#>>'{request,revision}'<>'1'
  or original_a#>>'{request,key}'<>key_a::text or original_a->>'duplicate'<>'false' then raise exception 'phase08_initial_receipt'; end if;
 r:=public.pronto_restaurant_guest_service(slug,secret_a,'request',jsonb_build_object('key',key_a,'kind','assistance'));
 if r->'request'<>original_a->'request' or r->>'duplicate'<>'true' then raise exception 'phase08_exact_retry'; end if;
 begin
  perform public.pronto_restaurant_guest_service(slug,secret_a,'request',jsonb_build_object('key',key_a,'kind','waiter'));
  raise exception 'phase08_key_payload_changed';
 exception when serialization_failure then if sqlerrm<>'restaurant_service_conflict' then raise; end if; end;
 r:=public.pronto_restaurant_guest_service(slug,secret_a,'request',jsonb_build_object('key',key_a_retry,'kind','assistance'));
 if r#>>'{request,id}'<>request_a::text or r#>>'{request,key}'<>key_a_retry::text or r->>'duplicate'<>'true' then
  raise exception 'phase08_active_dedupe_receipt_key'; end if;
 request_b:=(public.pronto_restaurant_guest_service(slug,secret_b,'request',jsonb_build_object('key',key_b,'kind','assistance'))#>>'{request,id}')::uuid;
 if request_a=request_b then raise exception 'phase08_other_browser_call_coalesced'; end if;
 snapshot:=public.pronto_restaurant_guest_service(slug,secret_a,'snapshot');
 if jsonb_array_length(snapshot->'requests')<>1 or snapshot#>>'{requests,0,id}'<>request_a::text
  or snapshot#>>'{requests,0,key}'<>key_a::text or snapshot::text like '%258841234567%' then raise exception 'phase08_guest_scope'; end if;
 r:=public.pronto_restaurant_guest_service(slug,secret_a,'lookup',jsonb_build_object('key',key_b));
 if r->>'matched'<>'false' or r->'request'<>'null'::jsonb then raise exception 'phase08_foreign_receipt_read'; end if;
 begin
  perform public.pronto_restaurant_service_queue(company,branch_a);
  raise exception 'phase08_anon_staff_queue';
 exception when insufficient_privilege then null; end;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',cook_id::text,true);
 begin
  perform public.pronto_restaurant_service_queue(company,branch_a);
  raise exception 'phase08_kitchen_staff_queue';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',stock_id::text,true);
 begin
  perform public.pronto_restaurant_service_queue(company,branch_a);
  raise exception 'phase08_stock_staff_queue';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',outsider_id::text,true);
 begin
  perform public.pronto_restaurant_service_lookup(other_company,other_branch,request_a,key_ack);
  raise exception 'phase08_foreign_staff_lookup';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',waiter_id::text,true);
 begin
  perform public.pronto_restaurant_service_queue(company,branch_b);
  raise exception 'phase08_unassigned_branch';
 exception when insufficient_privilege then null; end;
 queue:=public.pronto_restaurant_service_queue(company,branch_a);
 if queue->>'pending_count'<>'2' or queue->>'acknowledged_count'<>'0' or queue->>'total_count'<>'2'
  or queue->>'has_more'<>'false' or queue->'next_cursor'<>'null'::jsonb then raise exception 'phase08_staff_counts'; end if;
 if exists(select 1 from jsonb_array_elements(queue->'requests') x where x ?| array['key','session_id','phone','customer_name','token_hash','total_cents','reference']) then
  raise exception 'phase08_staff_private_payload'; end if;
 original_ack:=public.pronto_restaurant_service_decide(company,branch_a,request_a,1,'acknowledge',key_ack);
 if original_ack#>>'{request,revision}'<>'2' or original_ack#>>'{request,status}'<>'acknowledged' or original_ack#>'{request,acknowledged_at}'='null'::jsonb then
  raise exception 'phase08_staff_acknowledge'; end if;
 r:=public.pronto_restaurant_service_lookup(company,branch_a,request_a,gen_random_uuid());
 if r->>'matched'<>'false' or r->'request'<>'null'::jsonb then raise exception 'phase08_unmatched_staff_lookup'; end if;
 begin
  perform public.pronto_restaurant_service_decide(company,branch_a,request_a,1,'resolve',gen_random_uuid());
  raise exception 'phase08_staff_revision_ignored';
 exception when serialization_failure then if sqlerrm<>'restaurant_service_changed' then raise; end if; end;
 begin
  perform public.pronto_restaurant_service_decide(company,branch_a,request_a,2,'cancel',gen_random_uuid(),'');
  raise exception 'phase08_cancel_without_reason';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_service_reason_required' then raise; end if; end;
 r:=public.pronto_restaurant_service_decide(company,branch_a,request_a,2,'resolve',key_resolve);
 if r#>>'{request,status}'<>'resolved' or r#>>'{request,revision}'<>'3' then raise exception 'phase08_resolve'; end if;
 r:=public.pronto_restaurant_service_decide(company,branch_a,request_a,1,'acknowledge',key_ack);
 if r->'request'<>original_ack->'request' or r->>'duplicate'<>'true' then raise exception 'phase08_decision_receipt_not_original'; end if;
 r:=public.pronto_restaurant_service_lookup(company,branch_a,request_a,key_ack);
 if r->'request'<>original_ack->'request' or r->>'matched'<>'true' then raise exception 'phase08_decision_lookup_not_original'; end if;
 begin
  perform public.pronto_restaurant_service_decide(company,branch_a,request_a,1,'acknowledge',key_ack,'Changed payload');
  raise exception 'phase08_decision_key_reused';
 exception when serialization_failure then if sqlerrm<>'restaurant_service_conflict' then raise; end if; end;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 r:=public.pronto_restaurant_guest_service(slug,secret_a,'lookup',jsonb_build_object('key',key_a));
 if r->'request'<>original_a->'request' then raise exception 'phase08_guest_lookup_not_original'; end if;
 snapshot:=public.pronto_restaurant_guest_service(slug,secret_a,'snapshot');
 if snapshot#>>'{requests,0,status}'<>'resolved' or snapshot#>>'{requests,0,revision}'<>'3' then raise exception 'phase08_current_snapshot_stale'; end if;
 r:=public.pronto_restaurant_guest_service(slug,secret_a,'request',jsonb_build_object('key',key_a_retry,'kind','assistance'));
 if r#>>'{request,status}'<>'pending' or r->>'duplicate'<>'true' then raise exception 'phase08_dedupe_receipt_recreated_after_resolution'; end if;
 begin
  perform public.pronto_restaurant_guest_service(slug,secret_a,'request',jsonb_build_object('key',gen_random_uuid(),'kind','waiter'));
  raise exception 'phase08_cooldown_missing';
 exception when raise_exception then if sqlerrm<>'restaurant_service_rate_limited' then raise; end if; end;
 reset role;
 update pronto_private.restaurant_service_requests set created_at=clock_timestamp()-interval '31 seconds' where session_id in (session_a,session_b);
 set local role anon;
 waiter_request:=(public.pronto_restaurant_guest_service(slug,secret_a,'request',jsonb_build_object('key',gen_random_uuid(),'kind','waiter'))#>>'{request,id}')::uuid;
 reset role;
 update pronto_private.restaurant_service_requests set created_at=clock_timestamp()-interval '31 seconds' where session_id=session_a;
 set local role anon;
 original_bill:=public.pronto_restaurant_guest_service(slug,secret_a,'request',jsonb_build_object('key',key_bill,'kind','bill','confirmed',true));
 bill_request:=(original_bill#>>'{request,id}')::uuid;
 if original_bill#>>'{bill,requested}'<>'true' or original_bill->>'duplicate'<>'false' then raise exception 'phase08_bill_flag'; end if;
 reset role;
 if not exists(select 1 from pronto_private.restaurant_tabs where id=tab and state='open' and bill_requested_at is not null and bill_requested_by is null)
  or exists(select 1 from public.pronto_sales where business_id=company) then raise exception 'phase08_bill_changed_payment'; end if;
 select count(*) into previous_count from pronto_private.restaurant_service_requests where kind='bill' and tab_id=tab;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 perform public.pronto_restaurant_service_decide(company,branch_a,bill_request,1,'resolve',gen_random_uuid());
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 r:=public.pronto_restaurant_guest_service(slug,secret_a,'request',jsonb_build_object('key',gen_random_uuid(),'kind','bill','confirmed',true));
 if r#>>'{request,id}'<>bill_request::text or r#>>'{request,status}'<>'resolved' or r#>>'{bill,requested}'<>'true' or r->>'duplicate'<>'true' then
  raise exception 'phase08_resolved_bill_repeated'; end if;
 r:=public.pronto_restaurant_guest_service(slug,secret_b,'request',jsonb_build_object('key',key_bill_b,'kind','bill','confirmed',true));
 if r#>>'{request,id}'<>bill_request::text or r#>>'{request,key}'<>key_bill_b::text or r->>'duplicate'<>'true' then
  raise exception 'phase08_shared_bill_not_coalesced'; end if;
 snapshot:=public.pronto_restaurant_guest_service(slug,secret_b,'snapshot');
 if jsonb_array_length(snapshot->'requests')<>2 then raise exception 'phase08_shared_bill_participation'; end if;
 snapshot:=public.pronto_restaurant_guest_service(slug,secret_c,'snapshot');
 if jsonb_array_length(snapshot->'requests')<>0 or snapshot#>>'{bill,requested}'<>'true' then raise exception 'phase08_unrequested_foreign_bill_history'; end if;
 reset role;
 if (select count(*) from pronto_private.restaurant_service_requests where kind='bill' and tab_id=tab)<>previous_count then
  raise exception 'phase08_shared_bill_duplicate_notification'; end if;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 perform public.pronto_restaurant_action('bill_resume',jsonb_build_object('business_id',company,'branch_id',branch_a,'tab_id',tab));
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 r:=public.pronto_restaurant_guest_service(slug,secret_a,'request',jsonb_build_object('key',key_bill,'kind','bill','confirmed',true));
 if r->'request'<>original_bill->'request' then raise exception 'phase08_bill_original_receipt_changed'; end if;
 snapshot:=public.pronto_restaurant_guest_service(slug,secret_a,'snapshot');
 if snapshot#>>'{bill,requested}'<>'false' then raise exception 'phase08_old_bill_retry_reblocked_tab'; end if;
 second_bill:=(public.pronto_restaurant_guest_service(slug,secret_b,'request',jsonb_build_object('key',key_second_bill,'kind','bill','confirmed',true))#>>'{request,id}')::uuid;
 if second_bill=bill_request then raise exception 'phase08_new_bill_cycle_not_created'; end if;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',waiter_id::text,true);
 r:=public.pronto_restaurant_service_decide(company,branch_a,second_bill,1,'acknowledge',key_second_ack);
 perform public.pronto_restaurant_action('bill_resume',jsonb_build_object('business_id',company,'branch_id',branch_a,'tab_id',tab));
 r:=public.pronto_restaurant_service_lookup(company,branch_a,second_bill,key_second_ack);
 if r#>>'{request,status}'<>'acknowledged' or r#>>'{request,revision}'<>'2' then raise exception 'phase08_trigger_rewrote_receipt'; end if;
 reset role;
 if not exists(select 1 from pronto_private.restaurant_service_requests where id=second_bill and status='cancelled' and revision=3) then
  raise exception 'phase08_resume_failed_to_cancel_bill'; end if;

 -- Expiry blocks new digital sales, not reading or requesting the existing
 -- account. Accepted own orders retain access to ordinary service calls.
 update pronto_private.restaurant_entitlements set status='suspended' where business_id=company and branch_id=branch_a;
 update pronto_private.restaurant_service_requests set created_at=clock_timestamp()-interval '31 seconds' where session_id in (session_a,session_b);
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 snapshot:=public.pronto_restaurant_guest_service(slug,secret_a,'snapshot');
 if snapshot->'allowed_kinds'<>'["bill"]'::jsonb then raise exception 'phase08_expired_no_order_permission'; end if;
 begin
  perform public.pronto_restaurant_guest_service(slug,secret_a,'request',jsonb_build_object('key',gen_random_uuid(),'kind','cutlery'));
  raise exception 'phase08_expired_new_ordinary_call';
 exception when insufficient_privilege then if sqlerrm<>'restaurant_service_unavailable' then raise; end if; end;
 r:=public.pronto_restaurant_guest_service(slug,secret_a,'request',jsonb_build_object('key',gen_random_uuid(),'kind','bill','confirmed',true));
 if r#>>'{bill,requested}'<>'true' then raise exception 'phase08_expired_bill_denied'; end if;
 reset role;
 insert into pronto_private.restaurant_guest_orders(id,business_id,branch_id,table_id,tab_id,session_id,request_key,request_hash,menu_revision,status,
  items,total_cents,customer_name,phone,notice_version,revision,decision_key,decision_hash,decided_at,decided_by,accepted_lines,accepted_total_cents)
 values(accepted_order,company,branch_a,table_a,tab,session_b,gen_random_uuid(),decode(repeat('cd',32),'hex'),1,'accepted',
  jsonb_build_array(jsonb_build_object('product_id',product,'minutes',3,'extras','[]'::jsonb,'quantity',1,'name','Own accepted item','note','Private own note')),
  1000,'Private customer B','+258841234567','restaurant-guest-v1',2,gen_random_uuid(),decode(repeat('ef',32),'hex'),now(),owner_id,array[0],1000);
 insert into pronto_private.restaurant_tab_items(id,tab_id,product_id,product_name,unit,quantity,added_by,kitchen_status,counter_status,guest_order_id,guest_line_index,service_sector)
 values(gen_random_uuid(),tab,product,'Own accepted item','un',1,owner_id,'queued','pending',accepted_order,0,'kitchen') returning id into accepted_item;
 set local role anon;
 r:=public.pronto_restaurant_guest_service(slug,secret_b,'request',jsonb_build_object('key',gen_random_uuid(),'kind','napkins'));
 if r#>>'{request,status}'<>'pending' then raise exception 'phase08_expired_accepted_assistance_denied'; end if;
 r:=public.pronto_restaurant_guest_orders(slug,secret_a);
 if jsonb_array_length(r->'orders')<>0 then raise exception 'phase08_followup_foreign_orders'; end if;
 r:=public.pronto_restaurant_guest_orders(slug,secret_b);
 if jsonb_array_length(r->'orders')<>1 or r#>>'{orders,0,items,0,service_status}'<>'queued' then raise exception 'phase08_accepted_tracking'; end if;
 if r#>'{orders,0,items,0,cancel_reason}'<>'null'::jsonb then raise exception 'phase08_cancel_reason_before_cancellation'; end if;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform public.pronto_kitchen_cancel(company,branch_a,tab,accepted_item,'Ingrediente indisponível');
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 r:=public.pronto_restaurant_guest_orders(slug,secret_b);
 if r#>>'{orders,0,items,0,service_status}'<>'cancelled' or r#>>'{orders,0,items,0,cancel_reason}'<>'Ingrediente indisponível'
  or r#>'{orders,0,items,0,cancelled_at}'='null'::jsonb or r#>>'{orders,0,accepted_total_cents}'<>'1000' then
  raise exception 'phase08_own_cancellation_tracking'; end if;
 r:=public.pronto_restaurant_guest_orders(slug,secret_a);
 if jsonb_array_length(r->'orders')<>0 or r::text like '%Ingrediente indisponível%' then raise exception 'phase08_cancellation_scope'; end if;

 -- A shared bill also counts towards the twenty participated requests. The
 -- snapshot cannot silently omit a twenty-first request or show another guest.
 reset role;
 for n in 1..20 loop
  insert into pronto_private.restaurant_service_requests(business_id,branch_id,table_id,tab_id,session_id,kind,status,created_at,updated_at,resolved_at)
   values(company,branch_a,table_a,tab,session_c,'assistance','resolved',now()-interval '1 hour',now()-interval '1 hour',now()-interval '1 hour') returning * into row_request;
  row_key:=gen_random_uuid();
  insert into pronto_private.restaurant_service_receipts(session_id,request_key,business_id,branch_id,table_id,tab_id,request_id,request_hash,response)
   values(session_c,row_key,company,branch_a,table_a,tab,row_request.id,decode(repeat('01',32),'hex'),
    jsonb_build_object('request',pronto_private.restaurant_service_guest_state(row_request,row_key),'duplicate',false));
 end loop;
 set local role anon;
 snapshot:=public.pronto_restaurant_guest_service(slug,secret_c,'snapshot');
 if jsonb_array_length(snapshot->'requests')<>20 or snapshot->>'has_more'<>'false' then raise exception 'phase08_limit_snapshot'; end if;
 begin
  perform public.pronto_restaurant_guest_service(slug,secret_c,'request',jsonb_build_object('key',gen_random_uuid(),'kind','bill','confirmed',true));
  raise exception 'phase08_twenty_first_shared_bill';
 exception when raise_exception then if sqlerrm<>'restaurant_service_rate_limited' then raise; end if; end;
 reset role;
 select count(*) into previous_count from pronto_private.restaurant_service_receipts where session_id=session_a;
 for n in previous_count+1..100 loop
  insert into pronto_private.restaurant_service_receipts(session_id,request_key,business_id,branch_id,table_id,tab_id,request_id,request_hash,response)
   select session_id,gen_random_uuid(),business_id,branch_id,table_id,tab_id,request_id,request_hash,response
   from pronto_private.restaurant_service_receipts where session_id=session_a and request_key=key_a;
 end loop;
 set local role anon;
 r:=public.pronto_restaurant_guest_service(slug,secret_a,'request',jsonb_build_object('key',key_a,'kind','assistance'));
 if r->'request'<>original_a->'request' then raise exception 'phase08_exact_retry_blocked_by_rate_cap'; end if;
 begin
  perform public.pronto_restaurant_guest_service(slug,secret_a,'request',jsonb_build_object('key',gen_random_uuid(),'kind','waiter'));
  raise exception 'phase08_receipt_key_flood';
 exception when raise_exception then if sqlerrm<>'restaurant_service_rate_limited' then raise; end if; end;

 -- Revocation, expiry and a disabled QR invalidate live history immediately;
 -- only an exact previously held receipt remains recoverable.
 reset role;
 update pronto_private.restaurant_guest_sessions set status='blocked' where id=session_a;
 set local role anon;
 begin
  perform public.pronto_restaurant_guest_service(slug,secret_a,'snapshot');
  raise exception 'phase08_blocked_session_live_history';
 exception when insufficient_privilege then if sqlerrm<>'restaurant_service_unavailable' then raise; end if; end;
 r:=public.pronto_restaurant_guest_service(slug,secret_a,'lookup',jsonb_build_object('key',key_a));
 if r->>'matched'<>'true' or r->>'recovery'<>'true' then raise exception 'phase08_blocked_known_receipt'; end if;
 reset role;
 update pronto_private.restaurant_guest_sessions set status='authorized',created_at=now()-interval '2 hours',expires_at=now()-interval '1 minute' where id=session_a;
 set local role anon;
 begin
  perform public.pronto_restaurant_guest_service(slug,secret_a,'snapshot');
  raise exception 'phase08_expired_session_live_history';
 exception when insufficient_privilege then if sqlerrm<>'restaurant_service_unavailable' then raise; end if; end;
 reset role;
 update pronto_private.restaurant_guest_sessions set expires_at=now()+interval '2 hours' where id=session_a;
 update pronto_private.restaurant_table_qr set active=false where table_id=table_a;
 set local role anon;
 begin
  perform public.pronto_restaurant_guest_service(slug,secret_a,'snapshot');
  raise exception 'phase08_disabled_qr_live_history';
 exception when insufficient_privilege then if sqlerrm<>'restaurant_service_unavailable' then raise; end if; end;
 reset role;
 update pronto_private.restaurant_table_qr set active=true where table_id=table_a;

 -- Active paging is complete and ordered before limiting the result.
 reset role;
 for n in 1..51 loop
  row_session:=gen_random_uuid();
  insert into pronto_private.restaurant_guest_sessions(id,business_id,branch_id,table_id,qr_slug,tab_id,token_hash,credential_rotated,reference,status,decided_by)
   values(row_session,company,branch_a,table_a,slug,tab,extensions.digest(row_session::text,'sha256'),true,upper(lpad(to_hex(8000+n),8,'0')),'authorized',owner_id);
  insert into pronto_private.restaurant_service_requests(business_id,branch_id,table_id,tab_id,session_id,kind,created_at)
   values(company,branch_a,table_a,tab,row_session,'assistance',now()-make_interval(mins=>52-n));
 end loop;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',waiter_id::text,true);
 queue:=public.pronto_restaurant_service_queue(company,branch_a);
 if jsonb_array_length(queue->'requests')<>50 or queue->>'has_more'<>'true' then raise exception 'phase08_queue_first_page'; end if;
 page:=public.pronto_restaurant_service_queue(company,branch_a,(queue#>>'{next_cursor,created_at}')::timestamptz,(queue#>>'{next_cursor,id}')::uuid);
 select array_agg((x->>'id')::uuid) into ids from jsonb_array_elements((queue->'requests')||(page->'requests')) x;
 if cardinality(ids)<>(queue->>'total_count')::int or (select count(distinct id) from unnest(ids) id)<>cardinality(ids)
  or page->>'has_more'<>'false' or page->'next_cursor'<>'null'::jsonb then raise exception 'phase08_queue_lost_or_repeated_requests'; end if;
 begin
  perform public.pronto_restaurant_service_queue(company,branch_a,now(),null);
  raise exception 'phase08_partial_cursor';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_service_cursor_invalid' then raise; end if; end;

 -- A close atomically withdraws pending service work and authorization. Exact
 -- known receipts are still recoverable, without current table/account state.
 reset role;
 update pronto_private.restaurant_tabs set state='cancelled',closed_at=now() where id=tab;
 if exists(select 1 from pronto_private.restaurant_service_requests where tab_id=tab and status in ('pending','acknowledged')) then
  raise exception 'phase08_cancelled_tab_keeps_alerts'; end if;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 begin
  perform public.pronto_restaurant_guest_service(slug,secret_b,'snapshot');
  raise exception 'phase08_closed_session_history';
 exception when insufficient_privilege then if sqlerrm<>'restaurant_service_unavailable' then raise; end if; end;
 begin
  perform public.pronto_restaurant_guest_service(slug,secret_b,'request',jsonb_build_object('key',gen_random_uuid(),'kind','bill','confirmed',true));
  raise exception 'phase08_closed_session_new_call';
 exception when insufficient_privilege then if sqlerrm<>'restaurant_service_unavailable' then raise; end if; end;
 r:=public.pronto_restaurant_guest_service(slug,secret_a,'lookup',jsonb_build_object('key',key_a));
 if r->>'matched'<>'true' or r->>'recovery'<>'true' or r ? 'bill' or r ? 'requests' or r#>>'{request,id}'<>request_a::text then
  raise exception 'phase08_closed_lookup_recovery'; end if;
 r:=public.pronto_restaurant_guest_service(slug,secret_a,'request',jsonb_build_object('key',key_a,'kind','assistance'));
 if r->>'duplicate'<>'true' or r->>'recovery'<>'true' or r ? 'bill' then raise exception 'phase08_closed_exact_retry'; end if;

 -- Exercise the paid branch without issuing a new payment/fiscal document.
 reset role;
 update pronto_private.restaurant_entitlements set status='active' where business_id=company and branch_id=branch_a;
 select q.slug into paid_slug from pronto_private.restaurant_table_qr q where q.table_id=table_paid;
 insert into pronto_private.restaurant_tabs(id,business_id,branch_id,table_id,opened_by)
  values(gen_random_uuid(),company,branch_a,table_paid,owner_id) returning id into paid_tab;
 insert into pronto_private.restaurant_guest_sessions(id,business_id,branch_id,table_id,qr_slug,tab_id,token_hash,credential_rotated,reference,status,decided_by)
  values(paid_session,company,branch_a,table_paid,paid_slug,paid_tab,extensions.digest(secret_paid,'sha256'),true,'F0800001','authorized',owner_id);
 set local role anon;
 row_id:=(public.pronto_restaurant_guest_service(paid_slug,secret_paid,'request',jsonb_build_object('key',gen_random_uuid(),'kind','waiter'))#>>'{request,id}')::uuid;
 reset role;
 update pronto_private.restaurant_tabs set state='paid',closed_at=now() where id=paid_tab;
 if not exists(select 1 from pronto_private.restaurant_service_requests where id=row_id and status='resolved' and resolved_at is not null)
  or not exists(select 1 from pronto_private.restaurant_guest_sessions where id=paid_session and status='closed') then
  raise exception 'phase08_paid_lifecycle'; end if;

 -- Defense in depth: private tables and helpers are not Data API surfaces.
 if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='pronto_private' and c.relname like 'restaurant_service_%' and c.relkind='r'
   and (not c.relrowsecurity or has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE')
    or has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE'))) then raise exception 'phase08_private_table_exposed'; end if;
 if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='pronto_private' and p.proname like 'restaurant_service_%'
   and (has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE'))) then
  raise exception 'phase08_private_function_exposed'; end if;
 if has_function_privilege('anon','public.pronto_restaurant_service_queue(uuid,uuid,timestamptz,uuid)','EXECUTE')
  or has_function_privilege('anon','public.pronto_restaurant_service_decide(uuid,uuid,uuid,integer,text,uuid,text)','EXECUTE')
  or has_function_privilege('anon','public.pronto_restaurant_service_lookup(uuid,uuid,uuid,uuid)','EXECUTE') then raise exception 'phase08_staff_rpc_exposed'; end if;
end $test$;
rollback;
