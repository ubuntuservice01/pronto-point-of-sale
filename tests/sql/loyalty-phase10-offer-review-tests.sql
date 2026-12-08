-- Disposable PostgreSQL contract tests; no real stock or fiscal data.
begin;
set local request.method='POST';
select set_config('pronto.test_uid','11111111-1111-4111-8111-111111111111',true);
select set_config('pronto.test_role','owner',true);
do $test$
declare b uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; f uuid:='aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb';
 p uuid:='aaaaaaaa-aaaa-4aaa-8aaa-cccccccccccc'; b2 uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 f2 uuid:='bbbbbbbb-bbbb-4bbb-8bbb-aaaaaaaaaaaa'; r uuid; lot uuid:=gen_random_uuid(); result jsonb; payload jsonb; s jsonb;
begin
 update public.pronto_products set price_cents=11600,stock=4,revision=7 where id=p;
 insert into public.pronto_batches(id,business_id,product_id,lot_number,expires_on,qty,unit_cost_cents) values
 (gen_random_uuid(),b,p,'EXPIRED',(now() at time zone 'Africa/Maputo')::date-1,1,4000),
 (lot,b,p,'FEFO',(now() at time zone 'Africa/Maputo')::date+10,1,5000),
 (gen_random_uuid(),b,p,'LATER',(now() at time zone 'Africa/Maputo')::date+20,2,6000);
 result:=public.pronto_restaurant_loyalty(b,f,'reward_financial_create',jsonb_build_object(
 'kind','free_product','product_id',p,'name','Oferta teste','points_cost',10,'min_spend_cents',1000,'valid_days',30));
 r:=(result->>'rule_key')::uuid;
 payload:=jsonb_build_object('reward_id',r,'expected_version',0,'tax_mode','gratuitous_taxable','input_vat','deducted',
 'tax_reference','Synthetic legal review reference','accounting_note','Synthetic accounting proposal','basis_cents',5000,'rate_bps',1600);
 result:=public.pronto_restaurant_loyalty(b,f,'offer_fiscal_review',payload);
 if result->>'version'<>'1' then raise exception 'review not saved'; end if;
 select jsonb_build_object('snapshot',snapshot,'proposal',proposal) into s from pronto_private.loyalty_offer_fiscal_reviews where reward_id=r and version=1;
 if s->'snapshot'->>'batch_id'<>lot::text or s->'snapshot'->>'unit_cost_cents'<>'5000'
  or s->'proposal'->>'proposed_vat_cents'<>'800' or s->'proposal'->'approved' is distinct from 'false'::jsonb
  or s->'proposal'->'stock_reserved' is distinct from 'false'::jsonb then raise exception 'snapshot or simulation mismatch'; end if;
 if (select stock from public.pronto_products where id=p)<>4
 or (select qty from public.pronto_batches where id=lot)<>1
 or (select enabled from pronto_private.loyalty_rewards where id=r)
 or exists(select 1 from pronto_private.loyalty_ledger) then raise exception 'review changed operational state'; end if;
 begin
  perform public.pronto_restaurant_loyalty(b,f,'offer_fiscal_review',payload);
  raise exception 'stale version accepted';
 exception when serialization_failure then null; end;
 begin
  perform public.pronto_restaurant_loyalty(b,f,'offer_fiscal_review',payload||'{"expected_version":1,"approved":true}'::jsonb);
  raise exception 'client approval accepted';
 exception when invalid_parameter_value then null; end;
 begin
  perform public.pronto_restaurant_loyalty(b2,f2,'offer_fiscal_review',payload);
  raise exception 'cross tenant review accepted';
 exception when insufficient_privilege then null; end;
 perform set_config('pronto.test_role','manager',true);
 begin
  perform public.pronto_restaurant_loyalty(b,f,'offer_fiscal_review',payload||'{"expected_version":1}'::jsonb);
  raise exception 'manager wrote fiscal proposal';
 exception when insufficient_privilege then null; end;
 perform set_config('pronto.test_role','cashier',true);
 s:=public.pronto_restaurant_loyalty(b,f,'snapshot','{}');
 if exists(select 1 from jsonb_array_elements(s->'rewards') x where x->>'id'=r::text and x->'offer_review' is distinct from 'null'::jsonb) then
  raise exception 'cashier saw cost and fiscal proposal'; end if;
 perform set_config('pronto.test_role','owner',true);
 begin
  update pronto_private.loyalty_offer_fiscal_reviews set proposal='{}' where reward_id=r;
  raise exception 'review overwritten';
 exception when insufficient_privilege then null; end;
 update public.pronto_batches set unit_cost_cents=null where id=lot;
 begin
  perform public.pronto_restaurant_loyalty(b,f,'offer_fiscal_review',payload||'{"expected_version":1}'::jsonb);
  raise exception 'missing original lot cost accepted';
 exception when invalid_parameter_value then null; end;
 update public.pronto_batches set unit_cost_cents=5100 where id=lot;
 result:=public.pronto_restaurant_loyalty(b,f,'offer_fiscal_review',(payload-array['basis_cents','rate_bps'])||'{"expected_version":1,"tax_mode":"commercial_discount","input_vat":"unknown"}'::jsonb);
 if result->>'version'<>'2' then raise exception 'second version not saved'; end if;
 s:=public.pronto_restaurant_loyalty(b,f,'snapshot','{}');
 if not exists(select 1 from jsonb_array_elements(s->'rewards') x where x->>'id'=r::text and x->'offer_review'->>'version'='2'
  and x->'offer_review'->'proposal'->'proposed_vat_cents'='null'::jsonb)
  or (select count(*) from pronto_private.loyalty_offer_fiscal_reviews where reward_id=r)<>2 then raise exception 'history or null tax handling mismatch'; end if;
 if has_table_privilege('authenticated','pronto_private.loyalty_offer_fiscal_reviews','SELECT')
 or has_table_privilege('anon','pronto_private.loyalty_offer_fiscal_reviews','INSERT')
 or has_function_privilege('authenticated','pronto_private.loyalty_offer_fiscal_review(uuid,uuid,jsonb)','EXECUTE') then
  raise exception 'private review access'; end if;
end $test$;
rollback;
