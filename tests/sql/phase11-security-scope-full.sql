-- Run on disposable full Supabase schema only.
begin;
set local request.method='POST';
do $test$
declare own uuid:=gen_random_uuid(); mgr uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
 b uuid; foreign_b uuid; f uuid; f2 uuid; foreign_f uuid; plan uuid;
 p1 uuid; p2 uuid; p3 uuid; k uuid; r jsonb;
 payload jsonb:='{"kind":"visit","points":10,"min_spend_cents":100,"visits_required":1,"window_days":30,"priority":0}';
begin
 insert into auth.users(id,email,is_anonymous) values(own,own||'@example.test',false),(mgr,mgr||'@example.test',false),(outsider,outsider||'@example.test',false);
 insert into public.pronto_businesses(name,business_type) values('Security fixture','restaurant') returning id into b;
 insert into public.pronto_businesses(name,business_type) values('Other fixture','restaurant') returning id into foreign_b;
 insert into public.pronto_branches(business_id,name) values(b,'Branch A') returning id into f;
 insert into public.pronto_branches(business_id,name) values(b,'Branch B') returning id into f2;
 insert into public.pronto_branches(business_id,name) values(foreign_b,'Foreign branch') returning id into foreign_f;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Phase11 '||own,0,2) returning id into plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values(b,plan,now()+interval '1 day'),(foreign_b,plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values(b,own,'owner',null),(b,mgr,'manager',array[f]),(foreign_b,outsider,'owner',null);
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock) values(b,f,'SEC-A','Allowed',1000,2) returning id into p1;
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock) values(b,f2,'SEC-B','Denied branch',1000,2) returning id into p2;
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock) values(foreign_b,foreign_f,'SEC-C','Denied company',1000,2) returning id into p3;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',own::text,true);
 perform public.pronto_restaurant_loyalty(b,f,'configure','{"enabled":true}');
 r:=public.pronto_restaurant_loyalty(b,f2,'rule',payload);
 k:=(r->>'rule_key')::uuid;
 perform set_config('request.jwt.claim.sub',mgr::text,true);
 if not exists(select 1 from public.pronto_products where id=p1) or exists(select 1 from public.pronto_products where id in (p2,p3)) then raise exception 'product tenant/branch RLS isolation failed'; end if;
 if not exists(select 1 from public.pronto_branches where id=f) or exists(select 1 from public.pronto_branches where id in (f2,foreign_f)) then raise exception 'branch RLS isolation failed'; end if;
 begin
  perform public.pronto_restaurant_loyalty(b,f2,'snapshot','{}');
  raise exception 'unauthorized branch RPC accepted';
 exception when insufficient_privilege then null; end;
 begin
  perform public.pronto_restaurant_loyalty(foreign_b,foreign_f,'snapshot','{}');
  raise exception 'foreign company RPC accepted';
 exception when insufficient_privilege then null; end;
 begin
  perform public.pronto_restaurant_loyalty(b,f,'configure','{"enabled":false}');
  raise exception 'global setting changed by branch manager';
 exception when insufficient_privilege then if sqlerrm<>'loyalty_company_scope_required' then raise; end if; end;
 begin
  perform public.pronto_restaurant_loyalty(b,f,'rule',payload||jsonb_build_object('rule_key',k));
  raise exception 'other branch rule lineage changed';
 exception when insufficient_privilege then if sqlerrm<>'loyalty_rule_scope_denied' then raise; end if; end;
 r:=public.pronto_restaurant_loyalty(b,f,'snapshot','{}');
 if r->'company_metrics_visible' is distinct from 'false'::jsonb or r->'total_members' is distinct from 'null'::jsonb or r->'points_issued' is distinct from 'null'::jsonb then raise exception 'restricted manager metrics leaked'; end if;
 r:=public.pronto_restaurant_loyalty(b,f,'rule',payload);
 if r->>'version'<>'1' then raise exception 'authorized local rule creation failed'; end if;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 begin
  perform public.pronto_restaurant_loyalty(b,f,'snapshot','{}');
  raise exception 'anon accessed staff endpoint';
 exception when insufficient_privilege then null; end;
 reset role;
 if exists(select 1 from pronto_private.loyalty_rule_versions where business_id=b and rule_key=k and branch_id<>f2)
  or not exists(select 1 from pronto_private.loyalty_programs where business_id=b and enabled)
 then raise exception 'scope guard state mismatch'; end if;
end $test$;
rollback;
