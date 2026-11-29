begin;
do $test$
declare
 v_owner uuid:=gen_random_uuid(); v_stock uuid:=gen_random_uuid(); v_finance uuid:=gen_random_uuid();
 v_company uuid; v_other uuid; v_source uuid; v_target uuid; v_foreign uuid; v_plan uuid;
 v_product uuid; v_id uuid; v_answer jsonb;
begin
 insert into auth.users(id,email) values(v_owner,v_owner||'@example.test'),
  (v_stock,v_stock||'@example.test'),(v_finance,v_finance||'@example.test');
 insert into public.pronto_businesses(name) values('Transfer notices') returning id into v_company;
 insert into public.pronto_businesses(name) values('Transfer other company') returning id into v_other;
 insert into public.pronto_branches(business_id,name) values(v_company,'Armazém') returning id into v_source;
 insert into public.pronto_branches(business_id,name) values(v_company,'Balcão 1') returning id into v_target;
 insert into public.pronto_branches(business_id,name) values(v_other,'Filial externa') returning id into v_foreign;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Transfer notices '||v_owner,0,2) returning id into v_plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values(v_company,v_plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values
  (v_company,v_owner,'owner',null),(v_company,v_stock,'stock',array[v_target]),(v_company,v_finance,'finance',null);
 insert into public.pronto_products(business_id,branch_id,code,name,unit,price_cents,stock)
 values(v_company,v_source,'2M','Cerveja 2M','un',5000,30) returning id into v_product;
 insert into public.pronto_batches(business_id,product_id,lot_number,qty) values(v_company,v_product,'LOTE-TESTE',30);
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',v_owner::text,true);
 v_id:=(public.pronto_transfer_action('send',jsonb_build_object('business_id',v_company,
  'source_branch_id',v_source,'target_branch_id',v_target,'idempotency_key',gen_random_uuid(),
  'items',jsonb_build_array(jsonb_build_object('product_id',v_product,'quantity',12)),'reason','Reposição teste'))->>'transfer_id')::uuid;
 reset role;
 update public.pronto_stock_transfers set created_at=now()-interval '10 days' where id=v_id;
 insert into public.pronto_stock_transfers(business_id,source_branch_id,target_branch_id,sent_by,status,reason,idempotency_key,request_hash)
 select v_company,v_source,v_target,v_owner,'received','Movimento anterior',gen_random_uuid(),'closed'
 from generate_series(1,105);
 insert into public.pronto_stock_transfers(business_id,source_branch_id,target_branch_id,sent_by,status,reason,idempotency_key,request_hash)
 select v_company,v_source,v_target,v_owner,'in_transit','Ainda em trânsito',gen_random_uuid(),'pending'
 from generate_series(1,10);
 set local role authenticated;
 v_answer:=public.pronto_incoming_transfer_notices(v_company,v_source,0,v_id);
 if v_answer->>'total' is distinct from '0' or v_answer->>'detail' is not null then
  raise exception 'origin_should_not_receive_notice';
 end if;
 perform set_config('request.jwt.claim.sub',v_finance::text,true);
 begin
  perform public.pronto_incoming_transfer_notices(v_company,v_target,0,v_id);
  raise exception 'finance_received_notice_without_receipt_permission';
 exception when insufficient_privilege then
  if sqlerrm<>'incoming_transfer_access_denied' then raise; end if;
 end;
 perform set_config('request.jwt.claim.sub',v_stock::text,true);
 begin
  perform public.pronto_incoming_transfer_notices(v_company,v_source,0,null);
  raise exception 'stock_access_to_unassigned_branch';
 exception when insufficient_privilege then
  if sqlerrm<>'incoming_transfer_access_denied' then raise; end if;
 end;
 begin
  perform public.pronto_incoming_transfer_notices(v_company,v_foreign,0,null);
  raise exception 'stock_access_to_foreign_branch';
 exception when insufficient_privilege then
  if sqlerrm<>'incoming_transfer_access_denied' then raise; end if;
 end;
 v_answer:=public.pronto_incoming_transfer_notices(v_company,v_target,0,v_id);
 if v_answer->>'total' is distinct from '11' or jsonb_array_length(v_answer->'items')<>10
  or v_answer#>>'{items,0,source_name}' is not null
  or v_answer#>>'{detail,id}' is distinct from v_id::text
  or v_answer#>>'{detail,lines,0,product_name}' is distinct from 'Cerveja 2M' then
  raise exception 'pending_or_precise_details';
 end if;
 v_answer:=public.pronto_incoming_transfer_notices(v_company,v_target,1,null);
 if v_answer#>>'{items,0,id}' is distinct from v_id::text or jsonb_array_length(v_answer->'items')<>1 then
  raise exception 'old_pending_transfer_missing';
 end if;
 perform public.pronto_transfer_action('receive',jsonb_build_object('business_id',v_company,'transfer_id',v_id));
 v_answer:=public.pronto_incoming_transfer_notices(v_company,v_target,0,v_id);
 if v_answer->>'total' is distinct from '10' or v_answer#>>'{detail,status}' is distinct from 'received'
  or exists(select 1 from jsonb_array_elements(v_answer->'items') item where item->>'id'=v_id::text) then
  raise exception 'received_still_notified';
 end if;
end
$test$;
rollback;
