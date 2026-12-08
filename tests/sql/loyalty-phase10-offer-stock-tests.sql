-- Isolated fixture only: no live fiscal release, stock movements, payments or documents.
begin;
create table pronto_private.fiscal_issue_release(business_id uuid primary key,enabled boolean not null);
\ir ../../supabase/staged/restaurant_loyalty_offer_stock_phase104.sql
set local request.method='POST';
select set_config('pronto.test_uid','11111111-1111-4111-8111-111111111111',true);
select set_config('pronto.test_role','owner',true);
do $test$
declare b uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 f uuid:='aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb';
 p uuid:='aaaaaaaa-aaaa-4aaa-8aaa-cccccccccccc'; lot uuid:=gen_random_uuid();
 m uuid:=gen_random_uuid(); source_tab uuid:=gen_random_uuid(); source_sale uuid:=gen_random_uuid();
 rule_id uuid; visit_id uuid; tab1 uuid:=gen_random_uuid(); tab2 uuid:=gen_random_uuid();
 r uuid; h uuid; h2 uuid; key1 uuid:=gen_random_uuid(); key2 uuid:=gen_random_uuid();
 g uuid; table_id uuid; slug uuid; resp jsonb; data jsonb; tabid uuid;
begin
 perform public.pronto_restaurant_loyalty(b,f,'configure','{"enabled":true}');
 perform public.pronto_restaurant_loyalty(b,f,'rule','{"kind":"visit","points":20,"min_spend_cents":100,"visits_required":1,"window_days":30,"priority":0}');
 select id into rule_id from pronto_private.loyalty_rule_versions where business_id=b;
 insert into pronto_private.loyalty_members(id,business_id,phone_normalized,display_name,verified_at,verified_by)
 values(m,b,'+258841234567','Fixture',now(),auth.uid());
 insert into public.pronto_sales(id,business_id,branch_id,status,total_cents) values(source_sale,b,f,'completed',1000);
 insert into pronto_private.restaurant_tabs(id,business_id,branch_id,table_id) values(source_tab,b,f,gen_random_uuid());
 insert into pronto_private.loyalty_visits(business_id,branch_id,member_id,tab_id,sale_id,paid_at,eligible_cents)
 values(b,f,m,source_tab,source_sale,now(),1000) returning id into visit_id;
 insert into pronto_private.loyalty_ledger(business_id,member_id,kind,points_delta,rule_version_id,completed_visit_id,source_visits)
 values(b,m,'grant',20,rule_id,visit_id,array[visit_id]);
 foreach tabid in array array[tab1,tab2] loop
  table_id:=gen_random_uuid(); slug:=gen_random_uuid(); g:=gen_random_uuid();
  insert into pronto_private.restaurant_tabs(id,business_id,branch_id,table_id) values(tabid,b,f,table_id);
  insert into pronto_private.restaurant_table_qr(table_id,business_id,branch_id,slug) values(table_id,b,f,slug);
  insert into pronto_private.restaurant_guest_sessions(id,business_id,branch_id,table_id,tab_id,qr_slug,token_hash,credential_rotated,reference,status,expires_at)
  values(g,b,f,table_id,tabid,slug,extensions.digest(tabid::text,'sha256'),true,left(g::text,8),'authorized',now()+interval '1 hour');
  insert into pronto_private.loyalty_verified_sessions(session_id,business_id,member_id,verified_by) values(g,b,m,auth.uid());
 end loop;
 update public.pronto_products set stock=1,price_cents=11600 where id=p;
 insert into public.pronto_batches(id,business_id,product_id,lot_number,qty,unit_cost_cents,expires_on)
 values(lot,b,p,'TEST-LOT',1,5000,current_date+10);
 resp:=public.pronto_restaurant_loyalty(b,f,'reward_financial_create',jsonb_build_object('kind','free_product','product_id',p,'name','Oferta teste','points_cost',5,'min_spend_cents',1000,'valid_days',30));
 r:=(resp->>'rule_key')::uuid;
 data:=jsonb_build_object('reward_id',r,'expected_version',0,'tax_mode','gratuitous_taxable','input_vat','deducted','tax_reference','Synthetic test only','accounting_note','Synthetic test only','basis_cents',5000,'rate_bps',1600);
 perform public.pronto_restaurant_loyalty(b,f,'offer_fiscal_review',data);
 begin
  insert into pronto_private.loyalty_redemptions(business_id,member_id,reward_id,tab_id,request_key,expires_at,points_cost)
  values(b,m,r,tab1,key1,now()+interval '10 minutes',5);
  raise exception 'disabled offer reserved';
 exception when insufficient_privilege then null; end;
 if exists(select 1 from pronto_private.loyalty_lot_allocations) then raise exception 'blocked offer left point holds'; end if;
 -- Synthetic-only prerequisites; these cannot be created by the production merchant API.
 alter table pronto_private.loyalty_rewards drop constraint loyalty_financial_draft_only;
 update pronto_private.loyalty_rewards set enabled=true where id=r;
 insert into pronto_private.fiscal_issue_release values(b,true);
 begin
  insert into pronto_private.loyalty_redemptions(business_id,member_id,reward_id,tab_id,request_key,expires_at,points_cost)
  values(b,m,r,tab1,key1,now()+interval '10 minutes',5);
  raise exception 'pending fiscal proposal accepted';
 exception when insufficient_privilege then null; end;
 insert into pronto_private.loyalty_offer_fiscal_reviews(reward_id,version,business_id,branch_id,product_id,snapshot,proposal,created_by)
 select reward_id,2,business_id,branch_id,product_id,snapshot,proposal||'{"approved":true,"status":"approved_fiscal_review"}'::jsonb,auth.uid()
 from pronto_private.loyalty_offer_fiscal_reviews where reward_id=r and version=1;
 insert into pronto_private.loyalty_redemptions(business_id,member_id,reward_id,tab_id,request_key,expires_at,points_cost)
 values(b,m,r,tab1,key1,now()+interval '10 minutes',5) returning id into h;
 if not exists(select 1 from pronto_private.loyalty_offer_stock_holds where redemption_id=h and batch_id=lot and status='reserved')
 or (select sum(points) from pronto_private.loyalty_lot_allocations where redemption_id=h and status='reserved')<>5
 or (select stock from public.pronto_products where id=p)<>1
 or (select qty from public.pronto_batches where id=lot)<>1 then raise exception 'stock or point hold mismatch'; end if;
 begin
  insert into pronto_private.loyalty_redemptions(business_id,member_id,reward_id,tab_id,request_key,expires_at,points_cost)
  values(b,m,r,tab2,key2,now()+interval '10 minutes',5);
  raise exception 'stock double-booked';
 exception when invalid_parameter_value then if sqlerrm<>'loyalty_offer_stock_insufficient' then raise; end if; end;
 begin
  update public.pronto_products set stock=0 where id=p;
  raise exception 'reserved stock lost';
 exception when check_violation then null; end;
 begin
  update public.pronto_batches set qty=0 where id=lot;
  raise exception 'reserved lot lost';
 exception when check_violation then null; end;
 begin
  update pronto_private.loyalty_redemptions set fulfilled_at=now() where id=h;
  raise exception 'delivery allowed without fiscal adapter';
 exception when insufficient_privilege then null; end;
 begin
  update pronto_private.loyalty_redemptions set status='consumed' where id=h;
  raise exception 'points consumed without fiscal adapter';
 exception when insufficient_privilege then null; end;
 begin
  update pronto_private.restaurant_tabs set state='paid',sale_id=source_sale,closed_at=now() where id=tab1;
  raise exception 'tab paid with unresolved offer';
 exception when insufficient_privilege then null; end;
 perform public.pronto_restaurant_loyalty_reservation(b,f,'release',jsonb_build_object('request_key',key1));
 if (select status from pronto_private.loyalty_offer_stock_holds where redemption_id=h)<>'released'
 or (select sum(points) from pronto_private.loyalty_lot_allocations where redemption_id=h and status='released')<>5
 then raise exception 'release failed'; end if;
 insert into pronto_private.loyalty_redemptions(business_id,member_id,reward_id,tab_id,request_key,expires_at,points_cost)
 values(b,m,r,tab2,key2,now()+interval '10 minutes',5) returning id into h2;
 -- Existing expiry worker transitions the same reservation status. Test using release path,
 -- preserving the immutable expiration timestamp rather than rewriting it.
 perform public.pronto_restaurant_loyalty_reservation(b,f,'release',jsonb_build_object('request_key',key2));
 if (select status from pronto_private.loyalty_offer_stock_holds where redemption_id=h2)<>'released'
 or (select sum(points_delta) from pronto_private.loyalty_ledger where business_id=b and member_id=m)<>20
 then raise exception 'second release or balance mismatch'; end if;
 update public.pronto_batches set qty=0 where id=lot;
 update public.pronto_products set stock=0 where id=p;
 if has_table_privilege('authenticated','pronto_private.loyalty_offer_stock_holds','SELECT')
 or has_function_privilege('authenticated','pronto_private.loyalty_offer_reserve_stock()','EXECUTE')
 or has_function_privilege('anon','pronto_private.loyalty_offer_reserve_stock()','EXECUTE')
 then raise exception 'private offer stock exposed'; end if;
end $test$;
rollback;
