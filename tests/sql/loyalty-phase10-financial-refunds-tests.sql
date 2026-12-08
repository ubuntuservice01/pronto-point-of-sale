-- Isolated contract fixture only. DDL and all synthetic data are rolled back.
begin;
alter table public.pronto_sales add column discount_cents bigint default 0,
 add column net_subtotal_cents bigint,add column vat_amount_cents bigint,add column fiscal_snapshot jsonb;
alter table public.pronto_return_headers add column branch_id uuid,
 add column net_amount_cents bigint,add column vat_amount_cents bigint,add column fiscal_snapshot jsonb;
create table public.pronto_sale_items(business_id uuid,sale_id uuid,product_id uuid,qty numeric);
create table public.pronto_return_lines(business_id uuid,return_id uuid,product_id uuid,qty numeric);
\ir ../../supabase/staged/restaurant_loyalty_refund_core_phase104.sql
set local request.method='POST';
select set_config('pronto.test_uid','11111111-1111-4111-8111-111111111111',true);
select set_config('pronto.test_role','owner',true);
do $test$
declare b uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; f uuid:='aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb';
 p uuid:='aaaaaaaa-aaaa-4aaa-8aaa-cccccccccccc';
 m uuid:=gen_random_uuid(); old_tab uuid:=gen_random_uuid(); old_sale uuid:=gen_random_uuid(); rule_id uuid;
 v uuid; g uuid; t uuid; s uuid; rw uuid; h uuid; first_return uuid; second_return uuid; lot uuid;
 expired_case integer; before_balance bigint;
begin
 perform public.pronto_restaurant_loyalty(b,f,'configure','{"enabled":true}'::jsonb);
 perform public.pronto_restaurant_loyalty(b,f,'rule','{"kind":"visit","points":10,"min_spend_cents":100,"visits_required":1,"window_days":30,"priority":0}'::jsonb);
 select id into rule_id from pronto_private.loyalty_rule_versions where business_id=b;
 insert into pronto_private.loyalty_members(id,business_id,phone_normalized,display_name,verified_at,verified_by)
 values(m,b,'+258841234567','Fixture',now(),auth.uid());
 insert into public.pronto_sales(id,business_id,branch_id,status,total_cents) values(old_sale,b,f,'completed',1000);
 insert into pronto_private.restaurant_tabs(id,business_id,branch_id,table_id) values(old_tab,b,f,gen_random_uuid());
 insert into pronto_private.loyalty_visits(business_id,branch_id,member_id,tab_id,sale_id,paid_at,eligible_cents)
 values(b,f,m,old_tab,old_sale,now(),1000) returning id into v;
 insert into pronto_private.loyalty_ledger(business_id,member_id,kind,points_delta,rule_version_id,completed_visit_id,source_visits)
 values(b,m,'grant',10,rule_id,v,array[v]) returning id into g;
 select id into lot from pronto_private.loyalty_point_lots where grant_ledger_id=g;
 for expired_case in 0..1 loop
  t:=gen_random_uuid();s:=gen_random_uuid();rw:=gen_random_uuid();first_return:=gen_random_uuid();second_return:=gen_random_uuid();
  insert into public.pronto_sales(id,business_id,branch_id,status,total_cents,discount_cents,net_subtotal_cents,vat_amount_cents,fiscal_snapshot)
  values(s,b,f,'completed',1160,100,1000,160,'{}');
  insert into pronto_private.restaurant_tabs(id,business_id,branch_id,table_id) values(t,b,f,gen_random_uuid());
  insert into public.pronto_sale_items values(b,s,p,2);
  insert into pronto_private.loyalty_rewards(id,business_id,branch_id,name,kind,points_cost,discount_cents,enabled,ends_at)
  values(rw,b,f,'Desconto teste','fixed_discount',5,100,false,now()+interval '1 day');
  insert into pronto_private.loyalty_redemptions(business_id,member_id,reward_id,tab_id,request_key,expires_at,points_cost)
  values(b,m,rw,t,gen_random_uuid(),now()+interval '1 hour',5) returning id into h;
  update pronto_private.loyalty_redemptions set status='consumed',sale_id=s,completed_at=now(),fulfilled_at=now() where id=h;
  insert into pronto_private.loyalty_ledger(business_id,member_id,kind,points_delta,redemption_id)
  values(b,m,'consume',-5,h);
  update pronto_private.restaurant_tabs set state='paid',sale_id=s,closed_at=now() where id=t;
  if expired_case=1 then
   update pronto_private.loyalty_point_lots set granted_at=now()-interval '2 days',expires_at=now()-interval '1 day' where id=lot;
   perform pronto_private.loyalty_expire_member(b,m);
  end if;
  select sum(points_delta) into before_balance from pronto_private.loyalty_ledger where business_id=b and member_id=m;
  insert into public.pronto_return_headers(id,business_id,branch_id,sale_id,amount_cents,net_amount_cents,vat_amount_cents,fiscal_snapshot)
  values(first_return,b,f,s,580,500,80,'{}');
  insert into public.pronto_return_lines values(b,first_return,p,1);
  if pronto_private.loyalty_financial_restore_full(b,s)<>0 then raise exception 'partial return restored points'; end if;
  insert into public.pronto_return_headers(id,business_id,branch_id,sale_id,amount_cents,net_amount_cents,vat_amount_cents,fiscal_snapshot)
  values(second_return,b,f,s,580,500,80,null);
  insert into public.pronto_return_lines values(b,second_return,p,1);
  update public.pronto_sales set status='refunded' where id=s;
  if pronto_private.loyalty_financial_restore_full(b,s)<>0 then raise exception 'incomplete fiscal return restored points'; end if;
  update public.pronto_return_headers set fiscal_snapshot='{}' where id=second_return;
  if pronto_private.loyalty_financial_restore_full(b,s)<>5 or pronto_private.loyalty_financial_restore_full(b,s)<>0 then
   raise exception 'full return restoration or idempotency failed'; end if;
  if (select status from pronto_private.loyalty_redemptions where id=h)<>'reversed' or
   (select count(*) from pronto_private.loyalty_ledger where redemption_id=h and kind='redemption_refund')<>1 or
   (select sum(points) from pronto_private.loyalty_lot_allocations where redemption_id=h and status='restored')<>5 then
   raise exception 'restore journal mismatch'; end if;
  if (select sum(points_delta) from pronto_private.loyalty_ledger where business_id=b and member_id=m)
   <>(case when expired_case=0 then before_balance+5 else before_balance end) then
   raise exception 'expiry was renewed or legitimate points lost'; end if;
 end loop;
 if has_function_privilege('authenticated','pronto_private.loyalty_financial_restore_full(uuid,uuid)','EXECUTE') or
 has_function_privilege('anon','pronto_private.loyalty_financial_restore_full(uuid,uuid)','EXECUTE') then raise exception 'refund helper exposed'; end if;
end $test$;
rollback;
