-- Disposable tests only; no production data.
begin;
set local request.method='POST';
select set_config('pronto.test_uid','11111111-1111-4111-8111-111111111111',true);
select set_config('pronto.test_role','owner',true);
do $test$
declare b uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 f uuid:='aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb';
 p uuid:='aaaaaaaa-aaaa-4aaa-8aaa-cccccccccccc';
 rid uuid; result jsonb;
 base jsonb:='{"name":"Recompensa teste","points_cost":10,"min_spend_cents":10000,"valid_days":30}';
begin
 result:=public.pronto_restaurant_loyalty(b,f,'reward_financial_create',base||'{"kind":"fixed_discount","discount_cents":500}'::jsonb);
 rid:=(result->>'rule_key')::uuid;
 if not exists(select 1 from pronto_private.loyalty_rewards where id=rid and business_id=b and branch_id=f and not enabled and discount_cents=500 and min_spend_cents=10000) then raise exception 'draft not saved'; end if;
 perform public.pronto_restaurant_loyalty(b,f,'reward_financial_create',base||'{"kind":"percent_discount","discount_bps":1250}'::jsonb);
 perform public.pronto_restaurant_loyalty(b,f,'reward_financial_create',base||jsonb_build_object('kind','free_product','product_id',p));
 begin
  perform public.pronto_restaurant_loyalty(b,f,'reward_toggle',jsonb_build_object('reward_id',rid,'enabled',true));
  raise exception 'financial toggle accepted';
 exception when sqlstate '42501' then null; end;
 begin
  update pronto_private.loyalty_rewards set enabled=true where id=rid;
  raise exception 'financial activation accepted';
 exception when check_violation then null; end;
 begin
  perform public.pronto_restaurant_loyalty(b,f,'reward_financial_create',base||'{"kind":"percent_discount","discount_bps":10001}'::jsonb);
  raise exception 'invalid percentage accepted';
 exception when sqlstate '22023' then null; end;
 begin
  perform public.pronto_restaurant_loyalty(b,f,'reward_financial_create',base||'{"kind":"fixed_discount","discount_cents":500,"enabled":true}'::jsonb);
  raise exception 'unexpected field accepted';
 exception when sqlstate '22023' then null; end;
 begin
  perform public.pronto_restaurant_loyalty(b,f,'reward_financial_create',base||jsonb_build_object('kind','free_product','product_id',gen_random_uuid()));
  raise exception 'foreign product accepted';
 exception when sqlstate '42501' then null; end;
 result:=public.pronto_restaurant_loyalty(b,f,'snapshot','{}');
 if result->'financial_drafts_supported' is distinct from 'true'::jsonb or
  (select count(*) from jsonb_array_elements(result->'rewards') x where x->>'kind' in ('fixed_discount','percent_discount','free_product'))<>3 then
  raise exception 'draft snapshot incomplete'; end if;
 perform set_config('pronto.test_role','cashier',true);
 begin
  perform public.pronto_restaurant_loyalty(b,f,'reward_financial_create',base||'{"kind":"fixed_discount","discount_cents":500}'::jsonb);
  raise exception 'cashier created financial reward';
 exception when sqlstate '42501' then null; end;
 if has_function_privilege('anon','public.pronto_restaurant_loyalty(uuid,uuid,text,jsonb)','EXECUTE') or
  has_table_privilege('authenticated','pronto_private.loyalty_rewards','INSERT') then raise exception 'unsafe grants'; end if;
end $test$;
rollback;
