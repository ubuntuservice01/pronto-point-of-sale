-- Dedicated ephemeral CI database ONLY. Never apply against a linked project.
\if :{?disposable_offer_race}
\else
\quit
\endif
begin;
do $$begin
 if current_database()<>'pronto_rewards_offer_race' then raise exception 'not the disposable offer race database'; end if;
end$$;
create table pronto_private.fiscal_issue_release(business_id uuid primary key,enabled boolean not null);
\ir ../../supabase/staged/restaurant_loyalty_offer_stock_phase104.sql
set local request.method='POST';
select set_config('pronto.test_uid','11111111-1111-4111-8111-111111111111',true);
select set_config('pronto.test_role','owner',true);
do $test$
declare b uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 f uuid:='aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb';
 p uuid:='aaaaaaaa-aaaa-4aaa-8aaa-cccccccccccc';
 lot uuid:=gen_random_uuid(); r uuid; resp jsonb; data jsonb; rv uuid;
 m uuid; source_tab uuid; source_sale uuid; visit_id uuid;
 t uuid; g uuid; table_id uuid; slug uuid; idx int;
begin
 perform public.pronto_restaurant_loyalty(b,f,'configure','{"enabled":true}');
 perform public.pronto_restaurant_loyalty(b,f,'rule','{"kind":"visit","points":20,"min_spend_cents":100,"visits_required":1,"window_days":30,"priority":0}');
 select id into rv from pronto_private.loyalty_rule_versions where business_id=b;
 for idx in 1..2 loop
  m:=gen_random_uuid(); source_tab:=gen_random_uuid(); source_sale:=gen_random_uuid();
  t:=gen_random_uuid(); table_id:=gen_random_uuid(); slug:=gen_random_uuid(); g:=gen_random_uuid();
  insert into pronto_private.loyalty_members(id,business_id,phone_normalized,display_name,verified_at,verified_by)
  values(m,b,'+25884123456'||idx,'Synthetic race member '||idx,now(),auth.uid());
  insert into public.pronto_sales(id,business_id,branch_id,status,total_cents) values(source_sale,b,f,'completed',1000);
  insert into pronto_private.restaurant_tabs(id,business_id,branch_id,table_id) values(source_tab,b,f,gen_random_uuid());
  insert into pronto_private.loyalty_visits(business_id,branch_id,member_id,tab_id,sale_id,paid_at,eligible_cents)
  values(b,f,m,source_tab,source_sale,now(),1000) returning id into visit_id;
  insert into pronto_private.loyalty_ledger(business_id,member_id,kind,points_delta,rule_version_id,completed_visit_id,source_visits)
  values(b,m,'grant',20,rv,visit_id,array[visit_id]);
  insert into pronto_private.restaurant_tabs(id,business_id,branch_id,table_id) values(t,b,f,table_id);
  insert into pronto_private.restaurant_table_qr(table_id,business_id,branch_id,slug) values(table_id,b,f,slug);
  insert into pronto_private.restaurant_guest_sessions(id,business_id,branch_id,table_id,tab_id,qr_slug,token_hash,credential_rotated,reference,status,expires_at)
  values(g,b,f,table_id,t,slug,extensions.digest(t::text,'sha256'),true,left(g::text,8),'authorized',now()+interval '1 hour');
  insert into pronto_private.loyalty_verified_sessions(session_id,business_id,member_id,verified_by) values(g,b,m,auth.uid());
 end loop;
 update public.pronto_products set stock=1,price_cents=11600 where id=p;
 insert into public.pronto_batches(id,business_id,product_id,lot_number,qty,unit_cost_cents,expires_on)
 values(lot,b,p,'RACE-LOT',1,5000,current_date+10);
 resp:=public.pronto_restaurant_loyalty(b,f,'reward_financial_create',jsonb_build_object('kind','free_product','product_id',p,'name','Synthetic stock race','points_cost',5,'min_spend_cents',1000,'valid_days',30));
 r:=(resp->>'rule_key')::uuid;
 data:=jsonb_build_object('reward_id',r,'expected_version',0,'tax_mode','gratuitous_taxable','input_vat','deducted','tax_reference','Synthetic CI only','accounting_note','Synthetic CI only','basis_cents',5000,'rate_bps',1600);
 perform public.pronto_restaurant_loyalty(b,f,'offer_fiscal_review',data);
 -- These prerequisites are fictitious and confined to this disposable database.
 alter table pronto_private.loyalty_rewards drop constraint loyalty_financial_draft_only;
 update pronto_private.loyalty_rewards set enabled=true where id=r;
 insert into pronto_private.fiscal_issue_release values(b,true);
 insert into pronto_private.loyalty_offer_fiscal_reviews(reward_id,version,business_id,branch_id,product_id,snapshot,proposal,created_by)
 select reward_id,2,business_id,branch_id,product_id,snapshot,proposal||'{"approved":true,"status":"approved_fiscal_review"}'::jsonb,auth.uid()
 from pronto_private.loyalty_offer_fiscal_reviews where reward_id=r and version=1;
end $test$;
-- A private fixture helper creates a hold by the synthetic customer's index.
create function pronto_private.offer_race_hold(p_idx int,p_seconds int) returns uuid
language plpgsql set search_path to '' as $fn$
declare m uuid; t uuid; b uuid; r uuid; h uuid;
begin
 perform set_config('pronto.test_uid','11111111-1111-4111-8111-111111111111',true);
 perform set_config('pronto.test_role','owner',true);
 select id,business_id into strict m,b from pronto_private.loyalty_members where phone_normalized='+25884123456'||p_idx;
 select g.tab_id into strict t from pronto_private.loyalty_verified_sessions v join pronto_private.restaurant_guest_sessions g on g.id=v.session_id where v.member_id=m;
 select id into strict r from pronto_private.loyalty_rewards where business_id=b and kind='free_product';
 insert into pronto_private.loyalty_redemptions(business_id,member_id,reward_id,tab_id,request_key,expires_at,points_cost)
 values(b,m,r,t,gen_random_uuid(),now()+make_interval(secs=>p_seconds),5) returning id into h;
 insert into pronto_private.loyalty_ledger(business_id,member_id,kind,points_delta,redemption_id)
 values(b,m,'reserve',0,h);
 return h;
end $fn$;
revoke all on function pronto_private.offer_race_hold(int,int) from public,anon,authenticated;
commit;
