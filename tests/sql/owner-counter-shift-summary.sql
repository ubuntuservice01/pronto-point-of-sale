-- Exercise the owner report with isolated fixtures, then roll everything back.
begin;
do $test$
declare
 v_owner uuid:=gen_random_uuid(); v_cashier uuid:=gen_random_uuid();
 v_business uuid; v_other_company uuid; v_plan uuid;
 v_a uuid; v_b uuid; v_foreign uuid;
 v_s1 uuid; v_s2 uuid; v_open uuid; v_other_shift uuid;
 v_day date:=(now() at time zone 'Africa/Maputo')::date-2;
 v_midnight timestamptz;
 v_result jsonb;
begin
 v_midnight:=v_day::timestamp at time zone 'Africa/Maputo';
 insert into auth.users(id,email,is_anonymous) values
  (v_owner,v_owner||'@example.test',false),(v_cashier,v_cashier||'@example.test',false);
 insert into public.pronto_businesses(name) values('Shift report test') returning id into v_business;
 insert into public.pronto_businesses(name) values('Other shift report company') returning id into v_other_company;
 insert into public.pronto_branches(business_id,name) values(v_business,'Balcão A') returning id into v_a;
 insert into public.pronto_branches(business_id,name,active) values(v_business,'Balcão B',false) returning id into v_b;
 insert into public.pronto_branches(business_id,name) values(v_other_company,'Outro negócio') returning id into v_foreign;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Shift report '||v_owner,0,2) returning id into v_plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values (v_business,v_plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values
  (v_business,v_owner,'owner',null),(v_business,v_cashier,'cashier',array[v_a]);

 insert into public.pronto_cash_sessions(business_id,branch_id,operator_id,device_id,opening_cash_cents,
  status,opened_at,closed_at,counted_cash_cents,expected_at_close_cents)
 values(v_business,v_a,v_cashier,'Bar A',1000,'closed',
  v_midnight-interval '3 hours',v_midnight+interval '20 minutes',900,1000) returning id into v_s1;
 insert into public.pronto_cash_sessions(business_id,branch_id,operator_id,device_id,opening_cash_cents,
  status,opened_at,closed_at,expected_at_close_cents)
 values(v_business,v_b,v_cashier,'Bar B',1000,'closed',
  v_midnight-interval '5 hours',v_midnight+interval '10 minutes',1000) returning id into v_s2;
 insert into public.pronto_cash_sessions(business_id,branch_id,operator_id,device_id,opening_cash_cents,opened_at)
 values(v_business,v_a,v_cashier,'Bar A',1000,v_midnight+interval '1 hour') returning id into v_open;
 insert into public.pronto_cash_sessions(business_id,branch_id,operator_id,device_id,opening_cash_cents,
  status,opened_at,closed_at)
 values(v_other_company,v_foreign,v_cashier,'Outro balcão',1000,'closed',
  v_midnight-interval '5 hours',v_midnight+interval '1 hour') returning id into v_other_shift;
 insert into public.pronto_sales(business_id,branch_id,seller_id,session_id,subtotal_cents,total_cents,
  method,idempotency_key,created_at)
 values(v_business,v_a,v_cashier,v_s1,3500,3500,'cash',gen_random_uuid(),v_midnight-interval '2 hours'),
  (v_business,v_a,v_cashier,v_s1,1400,1400,'cash',gen_random_uuid(),v_midnight+interval '5 minutes'),
  (v_business,v_a,v_cashier,null,600,600,'cash',gen_random_uuid(),v_midnight+interval '5 minutes'),
  (v_business,v_a,v_cashier,v_open,900,900,'cash',gen_random_uuid(),v_midnight+interval '5 minutes'),
  (v_other_company,v_foreign,v_cashier,v_other_shift,9900,9900,'cash',gen_random_uuid(),v_midnight+interval '5 minutes');
 insert into pronto_private.shift_handovers(session_id,business_id,branch_id,terminal,outgoing_id,
  expected_cash_cents,counted_cash_cents,stock_counts,incoming_id,received_at,receipt_issue)
 values(v_s1,v_business,v_a,'Bar A',v_cashier,1000,900,
  '[{"name":"Cerveja","unit":"un","expected":18,"counted":16},{"name":"Água","unit":"un","expected":10,"counted":10}]',
  v_owner,v_midnight+interval '25 minutes','Faltam duas cervejas');

 set local role authenticated;
 perform set_config('request.jwt.claim.sub',v_cashier::text,true);
 begin
  perform public.pronto_owner_counter_shift_summary(v_business,null,v_day,v_day,0);
  raise exception 'cashier_read_owner_report';
 exception when insufficient_privilege then
  if sqlerrm<>'counter_summary_owner_required' then raise; end if;
 end;

 perform set_config('request.jwt.claim.sub',v_owner::text,true);
 v_result:=public.pronto_owner_counter_shift_summary(v_business,null,v_day,v_day,0);
 if (v_result->>'total')::int is distinct from 2 or
  (v_result#>>'{rows,0,id}')::uuid is distinct from v_s1 or
  (v_result#>>'{rows,0,sales_cents}')::bigint is distinct from 4900 or
  (v_result#>>'{rows,0,expected_cash_cents}')::bigint is distinct from 1000 or
  (v_result#>>'{rows,0,counted_cash_cents}')::bigint is distinct from 900 or
  v_result#>>'{rows,0,handover_status}' is distinct from 'issue' or
  jsonb_array_length(v_result#>'{rows,0,stock_differences}') is distinct from 1 or
  v_result#>>'{rows,0,stock_differences,0,name}' is distinct from 'Cerveja' or
  v_result#>>'{rows,1,counted_cash_cents}' is not null or
  (v_result#>>'{sales_without_shift,sales_cents}')::bigint is distinct from 600 then
  raise exception 'owner_shift_report_totals';
 end if;
 v_result:=public.pronto_owner_counter_shift_summary(v_business,v_b,v_day,v_day,0);
 if (v_result->>'total')::int is distinct from 1 or
  (v_result#>>'{rows,0,id}')::uuid is distinct from v_s2 then
  raise exception 'historical_branch_filter';
 end if;
 v_result:=public.pronto_owner_counter_shift_summary(v_business,null,v_day-1,v_day-1,0);
 if (v_result->>'total')::int is distinct from 0 then raise exception 'maputo_close_date_filter'; end if;
 v_result:=public.pronto_owner_counter_shift_summary(v_business,null,v_day,v_day,1);
 if (v_result->>'total')::int is distinct from 2 or jsonb_array_length(v_result->'rows') is distinct from 0 then
  raise exception 'page_total_invalid';
 end if;
 begin
  perform public.pronto_owner_counter_shift_summary(v_business,v_foreign,v_day,v_day,0);
  raise exception 'foreign_branch_report';
 exception when insufficient_privilege then
  if sqlerrm<>'counter_summary_branch_denied' then raise; end if;
 end;
end
$test$;
rollback;
