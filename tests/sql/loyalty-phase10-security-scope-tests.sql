-- Disposable PostgreSQL contract tests; no production mutations.
begin;
set local request.method='POST';
select set_config('pronto.test_uid','11111111-1111-4111-8111-111111111111',true);
select set_config('pronto.test_role','owner',true);
select set_config('pronto.test_company_scope','true',true);
do $test$
declare b uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 f uuid:='aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb';
 f2 uuid:=gen_random_uuid(); k uuid; r jsonb;
 payload jsonb:='{"kind":"visit","points":10,"min_spend_cents":100,"visits_required":1,"window_days":30,"priority":0}';
begin
 insert into public.pronto_branches(id,business_id) values(f2,b);
 perform public.pronto_restaurant_loyalty(b,f,'configure','{"enabled":true}');
 r:=public.pronto_restaurant_loyalty(b,f2,'rule',payload);
 k:=(r->>'rule_key')::uuid;
 perform set_config('pronto.test_role','manager',true);
 perform set_config('pronto.test_company_scope','false',true);
 begin
  perform public.pronto_restaurant_loyalty(b,f,'configure','{"enabled":false}');
  raise exception 'branch restricted manager disabled entire company';
 exception when insufficient_privilege then if sqlerrm<>'loyalty_company_scope_required' then raise; end if; end;
 r:=public.pronto_restaurant_loyalty(b,f,'snapshot','{}');
 if r->'company_metrics_visible' is distinct from 'false'::jsonb
  or r->'can_configure_program' is distinct from 'false'::jsonb
  or r->'total_members' is distinct from 'null'::jsonb
  or r->'points_issued' is distinct from 'null'::jsonb or r->'enabled' is distinct from 'true'::jsonb
 then raise exception 'company metrics leaked or program changed'; end if;
 begin
  perform public.pronto_restaurant_loyalty(b,f,'rule',payload||jsonb_build_object('rule_key',k));
  raise exception 'cross branch lineage changed';
 exception when insufficient_privilege then if sqlerrm<>'loyalty_rule_scope_denied' then raise; end if; end;
 begin
  perform public.pronto_restaurant_loyalty(b,f,'pause',jsonb_build_object('rule_key',k,'expected_version',1));
  raise exception 'cross branch rule paused';
 exception when insufficient_privilege then if sqlerrm<>'loyalty_rule_scope_denied' then raise; end if; end;
 if (select count(*) from pronto_private.loyalty_rule_versions where business_id=b and rule_key=k)<>1 then raise exception 'foreign lineage mutated'; end if;
 r:=public.pronto_restaurant_loyalty(b,f,'rule',payload);
 if r->>'version'<>'1' then raise exception 'local rule create failed'; end if;
 r:=public.pronto_restaurant_loyalty(b,f,'rule',payload||jsonb_build_object('rule_key',r->>'rule_key'));
 if r->>'version'<>'2' then raise exception 'local revision failed'; end if;
 perform set_config('pronto.test_company_scope','true',true);
 r:=public.pronto_restaurant_loyalty(b,f,'snapshot','{}');
 if r->'company_metrics_visible' is distinct from 'true'::jsonb or r->'can_configure_program' is distinct from 'true'::jsonb then raise exception 'global manager access lost'; end if;
 perform public.pronto_restaurant_loyalty(b,f,'configure','{"enabled":false}');
 perform set_config('pronto.test_role','cashier',true);
 r:=public.pronto_restaurant_loyalty(b,f,'snapshot','{}');
 if r->'company_metrics_visible' is distinct from 'false'::jsonb or r->'can_configure_program' is distinct from 'false'::jsonb then raise exception 'cashier global metrics'; end if;
 if has_function_privilege('anon','public.pronto_restaurant_loyalty(uuid,uuid,text,jsonb)','EXECUTE') then raise exception 'anon staff endpoint'; end if;
end $test$;
rollback;
