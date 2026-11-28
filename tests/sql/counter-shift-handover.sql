-- Test with temporary identities, products and cash sessions. All changes roll back.
begin;
do $test$
declare
 v_owner uuid:=gen_random_uuid(); v_out uuid:=gen_random_uuid(); v_in uuid:=gen_random_uuid();
 v_business uuid; v_plan uuid; v_branch uuid; v_other uuid;
 v_product uuid; v_unselected uuid; v_session uuid;
 v_payload jsonb; v_result jsonb;
begin
 insert into auth.users(id,email,is_anonymous) values
  (v_owner,v_owner||'@example.test',false),(v_out,v_out||'@example.test',false),(v_in,v_in||'@example.test',false);
 insert into public.pronto_businesses(name) values('Shift handover test') returning id into v_business;
 insert into public.pronto_branches(business_id,name) values(v_business,'Balcão A') returning id into v_branch;
 insert into public.pronto_branches(business_id,name) values(v_business,'Balcão B') returning id into v_other;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Shift test '||v_owner,0,2) returning id into v_plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at)
 values(v_business,v_plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values
  (v_business,v_owner,'owner',null),(v_business,v_out,'cashier',array[v_branch]),
  (v_business,v_in,'cashier',array[v_branch]);
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock)
 values(v_business,v_branch,'TEST-C','Cerveja',2000,18) returning id into v_product;
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock)
 values(v_business,v_branch,'TEST-A','Água',1000,10) returning id into v_unselected;

 set local role authenticated;
 v_payload:=jsonb_build_object('business_id',v_business,'branch_id',v_branch);
 perform set_config('request.jwt.claim.sub',v_owner::text,true);
 perform public.pronto_shift_handover_action('settings',v_payload||jsonb_build_object('product_ids',array[v_product]));

 perform set_config('request.jwt.claim.sub',v_out::text,true);
 begin
  perform public.pronto_shift_handover_action('settings',v_payload||jsonb_build_object('product_ids',array[v_unselected]));
  raise exception 'non_owner_configured_products';
 exception when insufficient_privilege then
  if sqlerrm<>'shift_owner_required' then raise; end if;
 end;
 begin
  perform public.pronto_shift_handover_snapshot(v_business,v_other);
  raise exception 'unassigned_branch_read';
 exception when insufficient_privilege then
  if sqlerrm<>'shift_access_denied' then raise; end if;
 end;
 v_session:=(public.pronto_cash_control('open',v_payload||jsonb_build_object(
  'device_id','Balcão A','opening_cash_cents',1000))->>'session_id')::uuid;
 v_payload:=v_payload||jsonb_build_object('session_id',v_session);
 begin
  perform public.pronto_shift_handover_action('submit',v_payload||jsonb_build_object('counts',jsonb_build_object(v_product,'16')));
  raise exception 'open_session_accepted';
 exception when insufficient_privilege then
  if sqlerrm<>'shift_closed_cash_required' then raise; end if;
 end;
 perform public.pronto_cash_control('request_close',v_payload);
 perform public.pronto_cash_control('close',v_payload||jsonb_build_object('counted_cash_cents',900));
 begin
  perform public.pronto_shift_handover_action('submit',v_payload||jsonb_build_object('counts',jsonb_build_object(v_unselected,'16')));
  raise exception 'unselected_product_accepted';
 exception when invalid_parameter_value then
  if sqlerrm<>'shift_invalid_counts' then raise; end if;
 end;
 perform public.pronto_shift_handover_action('submit',v_payload||jsonb_build_object('counts',jsonb_build_object(v_product,'16')));
 perform public.pronto_shift_handover_action('submit',v_payload||jsonb_build_object('counts',jsonb_build_object(v_product,'16.0')));
 begin
  perform public.pronto_shift_handover_action('receive',v_payload);
  raise exception 'self_confirmation_accepted';
 exception when insufficient_privilege then
  if sqlerrm<>'shift_different_operator_required' then raise; end if;
 end;

 perform set_config('request.jwt.claim.sub',v_in::text,true);
 v_result:=public.pronto_shift_handover_snapshot(v_business,v_branch);
 if jsonb_array_length(v_result->'handovers')<>1 or
  (v_result#>>'{handovers,0,stock_counts,0,expected}')::numeric is distinct from 18 or
  (v_result#>>'{handovers,0,stock_counts,0,counted}')::numeric is distinct from 16 or
  v_result#>>'{handovers,0,counted_cash_cents}' is not null then
  raise exception 'incoming_snapshot_invalid';
 end if;
 perform public.pronto_shift_handover_action('receive',v_payload||jsonb_build_object('receipt_issue','Contámos as 16 garrafas.'));
 perform public.pronto_shift_handover_action('receive',v_payload||jsonb_build_object('receipt_issue','Contámos as 16 garrafas.'));

 perform set_config('request.jwt.claim.sub',v_owner::text,true);
 v_result:=public.pronto_shift_handover_snapshot(v_business,v_branch);
 if jsonb_array_length(v_result->'handovers')<>1 or
  (v_result#>>'{handovers,0,incoming_id}')::uuid is distinct from v_in or
  (v_result#>>'{handovers,0,expected_cash_cents}')::int is distinct from 1000 or
  (v_result#>>'{handovers,0,counted_cash_cents}')::int is distinct from 900 or
  (select stock from public.pronto_products where id=v_product) is distinct from 18 then
  raise exception 'owner_snapshot_or_stock_invalid';
 end if;
end
$test$;
rollback;
