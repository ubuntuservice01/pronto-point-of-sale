begin;
do $test$
declare
 v_owner uuid:=gen_random_uuid(); v_manager uuid:=gen_random_uuid(); v_cashier uuid:=gen_random_uuid();
 v_shop uuid; v_other uuid; v_a uuid; v_b uuid; v_foreign uuid; v_plan uuid;
 v_cash_a uuid; v_cash_b uuid; v_cash_foreign uuid; v_tab uuid; v_result jsonb; v_next jsonb; v_last jsonb;
 v_today date:=(now() at time zone 'Africa/Maputo')::date;
 v_midnight timestamptz:=v_today::timestamp at time zone 'Africa/Maputo';
begin
 insert into auth.users(id,email) values(v_owner,v_owner||'@example.test'),
  (v_manager,v_manager||'@example.test'),(v_cashier,v_cashier||'@example.test');
 insert into public.pronto_businesses(name,business_type) values('Painel teste','restaurant') returning id into v_shop;
 insert into public.pronto_businesses(name,business_type) values('Outro negócio','general') returning id into v_other;
 insert into public.pronto_branches(business_id,name) values(v_shop,'Balcão A') returning id into v_a;
 insert into public.pronto_branches(business_id,name) values(v_shop,'Balcão B') returning id into v_b;
 insert into public.pronto_branches(business_id,name) values(v_other,'Filial externa') returning id into v_foreign;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Operations '||v_owner,0,2) returning id into v_plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values(v_shop,v_plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values
  (v_shop,v_owner,'owner',null),(v_shop,v_manager,'manager',array[v_a]),(v_shop,v_cashier,'cashier',array[v_a]);
 insert into public.pronto_profiles(user_id,display_name) values(v_owner,'Operador teste');
 insert into public.pronto_cash_sessions(business_id,branch_id,operator_id,device_id,opened_at) values
  (v_shop,v_a,v_owner,'Terminal A',v_midnight) returning id into v_cash_a;
 insert into public.pronto_cash_sessions(business_id,branch_id,operator_id,device_id,opened_at) values
  (v_shop,v_b,v_owner,'Terminal B',v_midnight) returning id into v_cash_b;
 insert into public.pronto_cash_sessions(business_id,branch_id,operator_id,device_id,opened_at) values
  (v_other,v_foreign,v_owner,'Terminal externo',v_midnight) returning id into v_cash_foreign;
 insert into public.pronto_sales(business_id,branch_id,seller_id,session_id,subtotal_cents,total_cents,method,idempotency_key,created_at)
 select v_shop,v_a,v_owner,v_cash_a,12000,12000,'cash',gen_random_uuid(),v_midnight
 from generate_series(1,32);
 insert into public.pronto_sales(business_id,branch_id,seller_id,session_id,subtotal_cents,total_cents,method,idempotency_key,created_at)
 values (v_shop,v_b,v_owner,v_cash_b,34000,34000,'cash',gen_random_uuid(),v_midnight),
  (v_other,v_foreign,v_owner,v_cash_foreign,56000,56000,'cash',gen_random_uuid(),v_midnight),
  (v_shop,v_a,v_owner,v_cash_a,78000,78000,'cash',gen_random_uuid(),v_midnight-interval '1 microsecond');
 insert into pronto_private.restaurant_tabs(id,business_id,branch_id,customer_label,opened_by,opened_at,bill_requested_at,bill_requested_by)
 values(gen_random_uuid(),v_shop,v_a,'Mesa 1',v_owner,v_midnight,v_midnight,v_owner) returning id into v_tab;
 insert into pronto_private.restaurant_tab_items(id,tab_id,product_id,product_name,quantity,unit,added_by,kitchen_status,added_at)
 values(gen_random_uuid(),v_tab,gen_random_uuid(),'Pizza Frango',1,'un',v_owner,'queued',v_midnight);
 insert into public.pronto_stock_transfers(business_id,source_branch_id,target_branch_id,sent_by,reason,idempotency_key,request_hash,created_at)
 values(v_shop,v_b,v_a,v_owner,'Reposição',gen_random_uuid(),'hash',v_midnight);

 set local role authenticated;
 perform set_config('request.jwt.claim.sub',v_owner::text,true);
 v_result:=public.pronto_operations_dashboard(v_shop,null,v_today,v_today,'sales',null,null);
 if jsonb_array_length(v_result->'branches')<>2 or jsonb_array_length(v_result->'events')<>30
  or v_result#>>'{pending,cash_open}' is distinct from '2' or v_result#>>'{pending,bills}' is distinct from '1'
  or v_result#>>'{pending,kitchen}' is distinct from '1' or v_result#>>'{pending,transfers}' is distinct from '1'
  or v_result->>'has_more' is distinct from 'true' then raise exception 'owner_panel_scope_or_counts'; end if;
 v_last:=v_result#>'{events,29}';
 v_next:=public.pronto_operations_dashboard(v_shop,null,v_today,v_today,'sales',(v_last->>'at')::timestamptz,v_last->>'key');
 if jsonb_array_length(v_next->'events')<>3 or v_next->>'has_more' is distinct from 'false' or exists(
  select 1 from jsonb_array_elements(v_next->'events') n
  join jsonb_array_elements(v_result->'events') f on n->>'key'=f->>'key'
 ) then raise exception 'operations_same_timestamp_pagination'; end if;
 v_result:=public.pronto_operations_dashboard(v_shop,v_a,v_today-1,v_today-1,'sales',null,null);
 if v_result#>>'{events,0,amount_cents}' is distinct from '78000' or jsonb_array_length(v_result->'events')<>1
  or v_result#>>'{pending,cash_open}' is distinct from '1' then raise exception 'maputo_date_or_independent_pending'; end if;

 perform set_config('request.jwt.claim.sub',v_manager::text,true);
 v_result:=public.pronto_operations_dashboard(v_shop,null,v_today,v_today,'stock',null,null);
 if jsonb_array_length(v_result->'branches')<>1 or v_result#>>'{pending,cash_open}' is distinct from '1'
  or v_result#>>'{events,0,kind}' is distinct from 'transfer_sent'
  or v_result#>>'{events,0,branch_name}' is distinct from 'Balcão A'
  or v_result#>>'{events,0,detail}' is not null or v_result#>>'{events,0,actor_name}' is not null then
  raise exception 'manager_branch_scope_or_route_disclosure';
 end if;
 begin
  perform public.pronto_operations_dashboard(v_shop,v_b,v_today,v_today,'all',null,null);
  raise exception 'manager_access_to_other_branch';
 exception when insufficient_privilege then
  if sqlerrm<>'operations_branch_denied' then raise; end if;
 end;
 begin
  perform public.pronto_operations_dashboard(v_other,null,v_today,v_today,'all',null,null);
  raise exception 'manager_access_to_other_business';
 exception when insufficient_privilege then
  if sqlerrm<>'operations_access_denied' then raise; end if;
 end;
 perform set_config('request.jwt.claim.sub',v_cashier::text,true);
 begin
  perform public.pronto_operations_dashboard(v_shop,null,v_today,v_today,'all',null,null);
  raise exception 'cashier_access_to_management_panel';
 exception when insufficient_privilege then
  if sqlerrm<>'operations_access_denied' then raise; end if;
 end;
end
$test$;
rollback;
