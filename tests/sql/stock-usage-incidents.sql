begin;
do $test$
declare
 v_owner uuid:=gen_random_uuid(); v_cashier uuid:=gen_random_uuid();
 v_business uuid; v_plan uuid; v_counter uuid; v_other uuid; v_product uuid; v_shift uuid;
 v_expired uuid; v_available uuid;
 v_gift uuid:=gen_random_uuid(); v_loss uuid:=gen_random_uuid(); v_reject uuid:=gen_random_uuid();
 v_data jsonb; v_item jsonb; v_result jsonb;
begin
 insert into auth.users(id,email,is_anonymous) values
  (v_owner,v_owner||'@example.test',false),(v_cashier,v_cashier||'@example.test',false);
 insert into public.pronto_businesses(name) values('Stock incident test') returning id into v_business;
 insert into public.pronto_branches(business_id,name) values(v_business,'Balcão A') returning id into v_counter;
 insert into public.pronto_branches(business_id,name) values(v_business,'Balcão B') returning id into v_other;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Stock incident '||v_owner,0,1) returning id into v_plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values(v_business,v_plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values
  (v_business,v_owner,'owner',null),(v_business,v_cashier,'cashier',array[v_counter]);
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock)
 values(v_business,v_counter,'2M','Cerveja',5000,8) returning id into v_product;
 insert into public.pronto_batches(business_id,product_id,lot_number,expires_on,qty)
 values(v_business,v_product,'EXP',(now() at time zone 'Africa/Maputo')::date-1,3) returning id into v_expired;
 insert into public.pronto_batches(business_id,product_id,lot_number,qty)
 values(v_business,v_product,'VALID',5) returning id into v_available;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',v_cashier::text,true);
 v_data:=jsonb_build_object('business_id',v_business,'branch_id',v_counter);
 v_shift:=(public.pronto_cash_control('open',v_data||jsonb_build_object(
  'device_id','Bar A','opening_cash_cents',0))->>'session_id')::uuid;
 v_item:=v_data||jsonb_build_object('incident_id',v_gift,'product_id',v_product,
  'session_id',v_shift,'quantity','2','category','gift','note','Oferta ao cliente');
 perform public.pronto_stock_usage_action('report',v_item);
 perform public.pronto_stock_usage_action('report',v_item);
 perform public.pronto_stock_usage_action('report',v_item||jsonb_build_object(
  'incident_id',v_loss,'quantity','3','category','spoiled','note','Lote vencido'));
 perform public.pronto_stock_usage_action('report',v_item||jsonb_build_object(
  'incident_id',v_reject,'quantity','1','category','internal','note','Consumo de teste'));
 v_result:=public.pronto_stock_usage_snapshot(v_business,v_counter);
 if jsonb_array_length(v_result->'items') is distinct from 3 or
  (select stock from public.pronto_products where id=v_product) is distinct from 8
  or not exists(select 1 from jsonb_array_elements(v_result->'items') i where i->>'session_id'=v_shift::text) then
  raise exception 'report_scope_or_stock_changed';
 end if;
 begin
  perform public.pronto_stock_usage_action('approve',v_item);
  raise exception 'cashier_reviewed';
 exception when insufficient_privilege then
  if sqlerrm<>'stock_usage_review_denied' then raise; end if;
 end;
 begin
  perform public.pronto_stock_usage_snapshot(v_business,v_other);
  raise exception 'other_branch_read';
 exception when insufficient_privilege then
  if sqlerrm<>'stock_usage_denied' then raise; end if;
 end;
 perform set_config('request.jwt.claim.sub',v_owner::text,true);
 perform public.pronto_stock_usage_action('approve',v_item);
 perform public.pronto_stock_usage_action('approve',v_item);
 if (select qty from public.pronto_batches where id=v_expired) is distinct from 3 or
  (select qty from public.pronto_batches where id=v_available) is distinct from 3 then
  raise exception 'gift_stock_or_duplicate';
 end if;
 perform public.pronto_stock_usage_action('approve',v_data||jsonb_build_object('incident_id',v_loss));
 perform public.pronto_stock_usage_action('reject',v_data||jsonb_build_object(
  'incident_id',v_reject,'note','Consumo não confirmado'));
 if (select stock from public.pronto_products where id=v_product) is distinct from 3
  or (select qty from public.pronto_batches where id=v_expired) is distinct from 0
  or (select count(*) from public.pronto_stock_movements where reference_id in(v_gift,v_loss,v_reject))<>2
  or exists(select 1 from public.pronto_cash_movements where session_id=v_shift) then
  raise exception 'approved_loss_or_rejection_stock';
 end if;
end
$test$;
rollback;
