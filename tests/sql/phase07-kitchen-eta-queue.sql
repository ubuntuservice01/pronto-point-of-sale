begin;
do $test$
declare
 owner_id uuid:=gen_random_uuid(); cook_id uuid:=gen_random_uuid(); cashier_id uuid:=gen_random_uuid();
 business_id uuid; other_business uuid; plan_id uuid; branch_a uuid; branch_b uuid; other_branch uuid;
 product_id uuid; tab_a uuid; tab_b uuid; other_tab uuid; preparing_id uuid; expedited_id uuid;
 test_table uuid:=gen_random_uuid(); guest_id uuid:=gen_random_uuid(); guest_order uuid:=gen_random_uuid(); slug uuid:=gen_random_uuid();
 result jsonb; second_page jsonb; cursor jsonb; identifiers uuid[]; first_id uuid;
begin
 insert into auth.users(id,email,is_anonymous) values(owner_id,owner_id||'@example.test',false),
  (cook_id,cook_id||'@example.test',false),(cashier_id,cashier_id||'@example.test',false);
 insert into public.pronto_businesses(name,business_type) values('Phase 07 priority kitchen','restaurant') returning id into business_id;
 insert into public.pronto_businesses(name,business_type) values('Phase 07 unrelated kitchen','restaurant') returning id into other_business;
 insert into public.pronto_branches(business_id,name) values(business_id,'Allowed kitchen') returning id into branch_a;
 insert into public.pronto_branches(business_id,name) values(business_id,'Unassigned kitchen') returning id into branch_b;
 insert into public.pronto_branches(business_id,name) values(other_business,'Other business') returning id into other_branch;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Phase07 priority '||owner_id,0,2) returning id into plan_id;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values(business_id,plan_id,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role) values(business_id,owner_id,'owner'),(business_id,cashier_id,'cashier');
 insert into public.pronto_products(business_id,branch_id,code,name,unit,price_cents)
 values(business_id,branch_a,'ETAQ','Conventional preparation','un',10000) returning id into product_id;
 insert into pronto_private.restaurant_tabs(id,business_id,branch_id,customer_label,opened_by)
 values(gen_random_uuid(),business_id,branch_a,'Kitchen A',owner_id) returning id into tab_a;
 insert into pronto_private.restaurant_tabs(id,business_id,branch_id,customer_label,opened_by)
 values(gen_random_uuid(),business_id,branch_b,'Forbidden branch',owner_id) returning id into tab_b;
 insert into pronto_private.restaurant_tabs(id,business_id,branch_id,customer_label,opened_by)
 values(gen_random_uuid(),other_business,other_branch,'Forbidden tenant',owner_id) returning id into other_tab;
 -- All 60 queued tasks have equal priority. The newest one would be on the
 -- second FIFO page before the authorized manager's persisted priority change.
 insert into pronto_private.restaurant_tab_items(id,tab_id,product_id,product_name,unit,quantity,added_by,kitchen_status,added_at)
 select gen_random_uuid(),tab_a,product_id,'Queued '||n,'un',1,owner_id,'queued',now()-make_interval(mins=>61-n)
 from generate_series(1,60) n;
 select id into expedited_id from pronto_private.restaurant_tab_items where tab_id=tab_a and product_name='Queued 60';
 update pronto_private.restaurant_tab_items set eta_priority=5,eta_priority_revision=2 where id=expedited_id;
 insert into pronto_private.restaurant_tab_items(id,tab_id,product_id,product_name,unit,quantity,added_by,kitchen_status,added_at,kitchen_started_at)
 values(gen_random_uuid(),tab_a,product_id,'Already preparing','un',1,owner_id,'preparing',now()-interval '65 minutes',now()-interval '3 minutes') returning id into preparing_id;
 insert into pronto_private.restaurant_tab_items(id,tab_id,product_id,product_name,unit,quantity,added_by,kitchen_status)
 values(gen_random_uuid(),tab_b,product_id,'Other branch must stay private','un',1,owner_id,'queued'),
  (gen_random_uuid(),other_tab,product_id,'Other company must stay private','un',1,owner_id,'queued');
 -- Bar lines use the real digital origin shape: physical table, scoped browser
 -- session and accepted order. Conventional items keep service_sector NULL.
 insert into pronto_private.restaurant_tables(id,business_id,branch_id,name) values(test_table,business_id,branch_a,'Bar fixture table');
 update pronto_private.restaurant_tabs set table_id=test_table where id=tab_a;
 insert into pronto_private.restaurant_table_qr(table_id,business_id,branch_id,slug,updated_by)
 values(test_table,business_id,branch_a,slug,owner_id);
 insert into pronto_private.restaurant_guest_sessions(id,business_id,branch_id,table_id,qr_slug,tab_id,token_hash,credential_rotated,reference,status,decided_by)
 values(guest_id,business_id,branch_a,test_table,slug,tab_a,decode(repeat('ab',32),'hex'),true,'F0700001','authorized',owner_id);
 insert into pronto_private.restaurant_guest_orders(id,business_id,branch_id,table_id,tab_id,session_id,request_key,request_hash,menu_revision,status,
  items,total_cents,customer_name,phone,notice_version,revision,decision_key,decision_hash,decided_at,decided_by,accepted_lines,accepted_total_cents)
 values(guest_order,business_id,branch_a,test_table,tab_a,guest_id,gen_random_uuid(),decode(repeat('cd',32),'hex'),1,'accepted',
  jsonb_build_array(jsonb_build_object('product_id',product_id,'minutes',3,'extras','[]'::jsonb)),10000,'Synthetic customer','+258840000001','restaurant-guest-v1',
  2,gen_random_uuid(),decode(repeat('ef',32),'hex'),now(),owner_id,array[0],10000);
 insert into pronto_private.restaurant_tab_items(id,tab_id,product_id,product_name,unit,quantity,added_by,kitchen_status,counter_status,guest_order_id,guest_line_index,service_sector)
 values(gen_random_uuid(),tab_a,product_id,'Bar must stay private','un',1,owner_id,'queued','pending',guest_order,0,'bar');
 insert into pronto_private.restaurant_tab_items(id,tab_id,product_id,product_name,unit,quantity,added_by,kitchen_status)
 values(gen_random_uuid(),tab_a,product_id,'Already ready','un',1,owner_id,'ready'),(gen_random_uuid(),tab_a,product_id,'Already cancelled','un',1,owner_id,'cancelled');

 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform public.pronto_owner_assign_staff_with_branches(business_id,cook_id,'Phase07 cook','kitchen',array[branch_a]);
 perform set_config('request.jwt.claim.sub',cook_id::text,true);
 result:=public.pronto_kitchen_eta_queue(business_id,null,null,null,null,null);
 if jsonb_array_length(result->'branches')<>1 or jsonb_array_length(result->'orders')<>50 or result->>'has_more'<>'true'
  or (result#>>'{orders,0,id}')::uuid<>preparing_id or (result#>>'{orders,1,id}')::uuid<>expedited_id then
  raise exception 'phase07_expediting_late_task_did_not_reach_first_page';
 end if;
 if exists(select 1 from jsonb_array_elements(result->'orders') x where x->>'branch_id'<>branch_a::text
  or x->>'service_sector'='bar' or x ? 'price_cents' or x ? 'total_cents' or x ? 'customer_name'
  or x ? 'guest_order_id' or x ? 'guest_line_index' or x ? 'sort_state' or x ? 'sort_priority') then
  raise exception 'phase07_kitchen_scope_or_private_payload_leak';
 end if;
 cursor:=result->'next_cursor';
 second_page:=public.pronto_kitchen_eta_queue(business_id,null,(cursor->>'time')::timestamptz,
  (cursor->>'id')::uuid,(cursor->>'priority')::integer,cursor->>'state');
 if jsonb_array_length(second_page->'orders')<>11 or second_page->>'has_more'<>'false'
  or second_page->'next_cursor'<>'null'::jsonb then raise exception 'phase07_priority_page_lost_tasks'; end if;
 select array_agg((x->>'id')::uuid) into identifiers
 from jsonb_array_elements((result->'orders')||(second_page->'orders')) x;
 if cardinality(identifiers)<>61 or (select count(distinct id) from unnest(identifiers) id)<>61 then
  raise exception 'phase07_priority_page_repeated_tasks';
 end if;
 if exists(select 1 from (
  select (x->>'added_at')::timestamptz as added_at,lag((x->>'added_at')::timestamptz) over(order by ord) as previous
  from jsonb_array_elements((result->'orders')||(second_page->'orders')) with ordinality rows(x,ord)
  where x->>'kitchen_status'='queued' and (x->>'eta_priority')::integer=0) ordered where added_at<previous) then
  raise exception 'phase07_equal_priority_not_fifo';
 end if;
 -- A cursor between the preparing and queued groups resumes with the expedited
 -- queued task. Existing work is never re-ordered merely by elapsed time.
 result:=public.pronto_kitchen_eta_queue(business_id,branch_a,now()-interval '65 minutes',preparing_id,0,'preparing');
 if (result#>>'{orders,0,id}')::uuid<>expedited_id then raise exception 'phase07_state_boundary_cursor'; end if;
 begin
  perform public.pronto_kitchen_eta_queue(business_id,null,now(),preparing_id,null,'queued');
  raise exception 'phase07_partial_cursor_accepted';
 exception when invalid_parameter_value then if sqlerrm<>'kitchen_cursor_invalid' then raise; end if; end;
 begin
  perform public.pronto_kitchen_eta_queue(business_id,null,now(),preparing_id,11,'queued');
  raise exception 'phase07_priority_cursor_out_of_bounds';
 exception when invalid_parameter_value then if sqlerrm<>'kitchen_cursor_invalid' then raise; end if; end;
 begin
  perform public.pronto_kitchen_eta_queue(business_id,null,now(),preparing_id,5,'preparing');
  raise exception 'phase07_preparing_cursor_priority_accepted';
 exception when invalid_parameter_value then if sqlerrm<>'kitchen_cursor_invalid' then raise; end if; end;
 begin
  perform public.pronto_kitchen_eta_queue(business_id,branch_b,null,null);
  raise exception 'phase07_unassigned_branch_visible';
 exception when insufficient_privilege then if sqlerrm<>'kitchen_access_denied' then raise; end if; end;
 begin
  perform public.pronto_kitchen_eta_queue(other_business,other_branch,null,null);
  raise exception 'phase07_other_company_visible';
 exception when insufficient_privilege then if sqlerrm<>'kitchen_access_denied' then raise; end if; end;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 begin
  perform public.pronto_kitchen_eta_queue(business_id,branch_a,null,null);
  raise exception 'phase07_cashier_bypassed_kitchen_role';
 exception when insufficient_privilege then if sqlerrm<>'kitchen_access_denied' then raise; end if; end;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform public.pronto_owner_staff_action('suspend',jsonb_build_object('business_id',business_id,'user_id',cook_id));
 perform set_config('request.jwt.claim.sub',cook_id::text,true);
 begin
  perform public.pronto_kitchen_eta_queue(business_id,branch_a,null,null);
  raise exception 'phase07_suspended_cook_visible';
 exception when insufficient_privilege then if sqlerrm<>'kitchen_access_denied' then raise; end if; end;
 reset role;
 if has_function_privilege('anon','public.pronto_kitchen_eta_queue(uuid,uuid,timestamptz,uuid,integer,text)','execute') then
  raise exception 'phase07_anonymous_kitchen_grant'; end if;
end $test$;
rollback;
