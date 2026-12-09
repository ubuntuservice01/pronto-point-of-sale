-- Synthetic data in disposable database. All mutations rolled back.
begin;
set local request.method='POST';
do $test$
declare own uuid:=gen_random_uuid(); manager uuid:=gen_random_uuid(); cashier uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
 b uuid; b2 uuid; f uuid; f2 uuid; f3 uuid; plan uuid; p uuid; batch uuid; cash uuid; t uuid:=gen_random_uuid(); item uuid:=gen_random_uuid();
 d date:=(now() at time zone 'Africa/Maputo')::date; r jsonb; quote jsonb; payment jsonb; sale uuid; member uuid;
begin
 insert into auth.users(id,email,is_anonymous) values(own,own||'@example.test',false),(manager,manager||'@example.test',false),(cashier,cashier||'@example.test',false),(outsider,outsider||'@example.test',false);
 insert into public.pronto_businesses(name,business_type) values('Report fixture','restaurant') returning id into b;
 insert into public.pronto_businesses(name,business_type) values('Other report tenant','restaurant') returning id into b2;
 insert into public.pronto_branches(business_id,name) values(b,'Branch A') returning id into f;
 insert into public.pronto_branches(business_id,name) values(b,'Branch B') returning id into f2;
 insert into public.pronto_branches(business_id,name) values(b2,'Other tenant') returning id into f3;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Report fixture '||own,0,2) returning id into plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values(b,plan,now()+interval '1 day'),(b2,plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values(b,own,'owner',null),(b,manager,'manager',array[f]),(b,cashier,'cashier',array[f]),(b2,outsider,'owner',null);
 insert into public.pronto_products(business_id,branch_id,code,name,unit,allow_fractional,price_cents,stock)
 values(b,f,'REP','Fixture dish','un',false,1000,10) returning id into p;
 insert into public.pronto_batches(business_id,product_id,lot_number,qty,unit_cost_cents) values(b,p,'REP',10,400) returning id into batch;
 if has_function_privilege('anon','public.pronto_restaurant_reports(uuid,uuid,date,date)','EXECUTE') then raise exception 'Anonymous report exposed'; end if;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',cashier::text,true);
 cash:=(public.pronto_cash_control('open',jsonb_build_object('business_id',b,'branch_id',f,'device_id','Report fixture','opening_cash_cents',0))->>'session_id')::uuid;
 t:=(public.pronto_restaurant_action('tab_open',jsonb_build_object('business_id',b,'branch_id',f,'operation_id',t,'customer_label','Synthetic'))->>'id')::uuid;
 perform public.pronto_restaurant_action('item_add',jsonb_build_object('business_id',b,'branch_id',f,'tab_id',t,'operation_id',item,'product_id',p,'quantity','1','send_to_kitchen',false));
 perform public.pronto_restaurant_action('counter_deliver',jsonb_build_object('business_id',b,'branch_id',f,'tab_id',t,'item_id',item));
 quote:=public.pronto_restaurant_checkout(b,f,t,'quote');
 payment:=jsonb_build_object('business_id',b,'branch_id',f,'tab_id',t,'operation_id',gen_random_uuid(),'method','cash','cash_received_cents',1000,'expected_total_cents',1000,'session_id',cash,'quote_fingerprint',quote->>'fingerprint');
 sale:=(public.pronto_restaurant_action('tab_pay',payment)->>'sale_id')::uuid;
 if sale is null then raise exception 'Fixture checkout failed'; end if;
 begin
  perform public.pronto_restaurant_reports(b,f,d,d);raise exception 'Cashier accessed report';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',manager::text,true);
 r:=public.pronto_restaurant_reports(b,f,d,d);
 if (r#>>'{totals,paid_tabs}')::int is distinct from 1 or (r#>>'{totals,gross_sales_cents}')::bigint is distinct from 1000
 or (r#>>'{totals,average_ticket_cents}')::bigint is distinct from 1000 or (r#>>'{totals,opened_tabs}')::int is distinct from 1
 or (r#>>'{totals,without_table}')::int is distinct from 1 or (r#>>'{by_day,0,gross_sales_cents}')::bigint is distinct from 1000
 or (r#>>'{by_product,0,quantity}')::numeric is distinct from 1 or (r#>>'{by_staff,0,paid_cents}')::bigint is distinct from 1000
 or (r#>>'{costs,estimated_cost_cents}')::bigint is distinct from 400
 or (r#>>'{costs,complete_cost_sales}')::int is distinct from 1
 or (r#>>'{loyalty,identified_members}')::int is distinct from 0
 or r#>'{loyalty,average_eligible_cents}' is distinct from 'null'::jsonb then raise exception 'Report totals mismatch: %',r; end if;
 begin
  perform public.pronto_restaurant_reports(b,f2,d,d);raise exception 'Manager escaped branch';
 exception when insufficient_privilege then null; end;
 begin
  perform public.pronto_restaurant_reports(b,f,d-93,d);raise exception 'Oversized report period accepted';
 exception when invalid_parameter_value then null; end;
 perform set_config('request.jwt.claim.sub',outsider::text,true);
 begin
  perform public.pronto_restaurant_reports(b,f,d,d);raise exception 'Other tenant escaped scope';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',own::text,true);
 r:=public.pronto_restaurant_reports(b,f2,d,d);
 if (r#>>'{totals,paid_tabs}')::int is distinct from 0 or r#>'{totals,average_ticket_cents}' is distinct from 'null'::jsonb then raise exception 'Empty branch leaked data'; end if;
 reset role;
 -- Synthetic historical visit, not a grant or activation of the rewards system.
 insert into pronto_private.loyalty_members(business_id,phone_normalized,display_name,verified_at,verified_by)
 values(b,'+258841234561','Synthetic private member',now(),own) returning id into member;
 insert into pronto_private.loyalty_visits(business_id,branch_id,member_id,tab_id,sale_id,paid_at,eligible_cents)
 values(b,f,member,t,sale,now(),1000);
 set local role authenticated;
 r:=public.pronto_restaurant_reports(b,f,d,d);
 if (r#>>'{loyalty,identified_members}')::int is distinct from 1
 or (r#>>'{loyalty,new_to_branch}')::int is distinct from 1
 or (r#>>'{loyalty,recorded_visits}')::int is distinct from 1
 or (r#>>'{loyalty,average_eligible_cents}')::numeric is distinct from 1000
 or r::text like '%+258841234561%' or r::text like '%Synthetic private member%' then
  raise exception 'Loyalty aggregate or privacy mismatch'; end if;
 r:=public.pronto_restaurant_reports(b,f2,d,d);
 if (r#>>'{loyalty,identified_members}')::int is distinct from 0 then raise exception 'Loyalty branch leakage'; end if;
 reset role;
 update public.pronto_batches set unit_cost_cents=null where id=batch;
 set local role authenticated;
 r:=public.pronto_restaurant_reports(b,f,d,d);
 if (r#>>'{costs,incomplete_cost_sales}')::int is distinct from 1 or r#>'{costs,estimated_cost_cents}' is distinct from 'null'::jsonb
 or r#>'{costs,estimated_contribution_before_returns_cents}' is distinct from 'null'::jsonb then raise exception 'Unknown cost hidden: %',r; end if;
 reset role;
end $test$;
rollback;
