-- Real PostgreSQL integration test: roles, RLS, idempotency, paid visits, refunds,
-- QR isolation, marketing consent, and audit. Rolls back ALL test mutations.
begin;
set local request.method='POST';
select set_config('pronto.test_uid','11111111-1111-4111-8111-111111111111',true);
select set_config('pronto.test_role','owner',true);
do $$
declare b uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
f uuid:='aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb';
tab uuid:='aaaaaaaa-aaaa-4aaa-8aaa-111111111111';
sale uuid:='aaaaaaaa-aaaa-4aaa-8aaa-222222222222';
guest uuid:='aaaaaaaa-aaaa-4aaa-8aaa-333333333333';
slug uuid:='aaaaaaaa-aaaa-4aaa-8aaa-444444444444';
secret text:=repeat('a',64);
r jsonb;
begin
 -- Explicitly disabled; program has to be enabled by an authorised owner.
 r:=public.pronto_restaurant_loyalty(b,f,'snapshot','{}'::jsonb);
 if r->>'enabled'<>'false' then raise exception 'program must start disabled'; end if;
 perform public.pronto_restaurant_loyalty(b,f,'configure','{"enabled":true}'::jsonb);
 r:=public.pronto_restaurant_loyalty(b,f,'rule',
  '{"kind":"visit","points":5,"min_spend_cents":100000,"visits_required":1,"window_days":30,"priority":0}'::jsonb);
 if (r->>'version')::integer<>1 then raise exception 'rule version'; end if;
 insert into public.pronto_sales(id,business_id,branch_id,status,total_cents)
 values(sale,b,f,'completed',100000);
 insert into pronto_private.restaurant_tabs(id,business_id,branch_id,table_id,state)
 values(tab,b,f,gen_random_uuid(),'open');
 insert into pronto_private.restaurant_table_qr(table_id,business_id,branch_id,slug)
 values((select table_id from pronto_private.restaurant_tabs where id=tab),b,f,slug);
 insert into pronto_private.restaurant_guest_sessions(
  id,business_id,branch_id,table_id,tab_id,qr_slug,token_hash,
  credential_rotated,reference,status,expires_at)
 select guest,business_id,branch_id,table_id,tab,slug,extensions.digest(secret,'sha256'),
  true,'12345678','authorized',now()+interval '1 hour'
 from pronto_private.restaurant_tabs where id=tab;
 insert into pronto_private.restaurant_guest_profiles(session_id,name,phone)
 values(guest,'Cliente teste','+258841234567');
 -- Owner/cashier validates in person; no trusting declared contact without it.
 raise notice 'LOYTEST: guest snapshot';
 r:=public.pronto_restaurant_guest_loyalty(slug,secret,'snapshot','{}'::jsonb);
 if r->>'verified'<>'false' then raise exception 'anonymous identity leaked'; end if;
 raise notice 'LOYTEST: verification';
 perform public.pronto_restaurant_loyalty(b,f,'verify',
  jsonb_build_object('session_id',guest,'present',true));
 raise notice 'LOYTEST: guest snapshot';
 r:=public.pronto_restaurant_guest_loyalty(slug,secret,'snapshot','{}'::jsonb);
 if r->>'verified'<>'true' or r->>'points'<>'0' then raise exception 'incorrect initial balance'; end if;
 raise notice 'LOYTEST: consent true';
 r:=public.pronto_restaurant_guest_loyalty(slug,secret,'consent','{"marketing":true}'::jsonb);
 if r->>'marketing_consent'<>'true' then raise exception 'marketing grant'; end if;
 raise notice 'LOYTEST: consent false';
 r:=public.pronto_restaurant_guest_loyalty(slug,secret,'consent','{"marketing":false}'::jsonb);
 if r->>'marketing_consent'<>'false' then raise exception 'marketing revocation'; end if;
 -- Invalid consent payload is rejected during the active session.
 begin
  perform public.pronto_restaurant_guest_loyalty(slug,secret,'consent','{"marketing":123}'::jsonb);
  raise exception 'invalid consent accepted';
 exception when others then
  if SQLSTATE <> '22023' then raise; end if;
 end;
 raise notice 'LOYTEST: payment';
 update pronto_private.restaurant_tabs set state='paid',sale_id=sale,closed_at=now() where id=tab;
 if (select coalesce(sum(points_delta),0) from pronto_private.loyalty_ledger
     where business_id=b)<>5 then raise exception 'paid sale should grant exactly 5 points'; end if;
 if (select count(*) from pronto_private.loyalty_visits where tab_id=tab)<>1 then
   raise exception 'paid visit idempotency'; end if;
 -- No second award on non-state transition.
 update pronto_private.restaurant_tabs set closed_at=now() where id=tab;
 if (select count(*) from pronto_private.loyalty_ledger where kind='grant')<>1 then
   raise exception 'duplicate award'; end if;
 -- A refund below the minimum applies an immutable compensating entry.
 insert into public.pronto_return_headers(id,business_id,sale_id,amount_cents)
 values('aaaaaaaa-aaaa-4aaa-8aaa-555555555555',b,sale,300);
 if (select coalesce(sum(points_delta),0) from pronto_private.loyalty_ledger
    where business_id=b)<>0 then raise exception 'refund did not reverse points'; end if;
 if (select count(*) from pronto_private.loyalty_ledger where kind='refund_reversal')<>1 then
    raise exception 'missing reversal'; end if;
 -- A second refund cannot reverse the same award again.
 insert into public.pronto_return_headers(id,business_id,sale_id,amount_cents)
 values('aaaaaaaa-aaaa-4aaa-8aaa-666666666666',b,sale,300);
 if (select count(*) from pronto_private.loyalty_ledger where kind='refund_reversal')<>1 then
    raise exception 'duplicated refund reversal'; end if;
 begin
  update pronto_private.loyalty_ledger set points_delta=999 where kind='grant';
  raise exception 'ledger accepted mutation';
 exception when others then
  raise notice 'LOYTEST caught sqlstate=%, message=%',SQLSTATE,SQLERRM;
  if SQLSTATE <> '42501' then raise; end if;
 end;
 -- A different business/branch never accesses the member via staff RPC.
 begin
  perform public.pronto_restaurant_loyalty(
   'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',f,'snapshot','{}'::jsonb);
  raise exception 'cross-tenant branch allowed';
 exception when others then
  raise notice 'LOYTEST caught sqlstate=%, message=%',SQLSTATE,SQLERRM;
  if SQLSTATE <> '42501' then raise; end if;
 end;
 -- No arbitrary credential can view the member balance.
 raise notice 'LOYTEST: wrong secret';
 begin
  perform public.pronto_restaurant_guest_loyalty(slug,repeat('b',64),'snapshot','{}'::jsonb);
  raise exception 'wrong guest credential allowed';
 exception when others then
  raise notice 'LOYTEST caught sqlstate=%, message=%',SQLSTATE,SQLERRM;
  if SQLSTATE <> '42501' then raise; end if;
 end;
 -- Consent becomes read-only after payment. Even a known credential
 -- cannot modify preferences after closure of the visit.
 begin
  perform public.pronto_restaurant_guest_loyalty(slug,secret,'consent','{"marketing":true}'::jsonb);
  raise exception 'post-payment consent accepted';
 exception when others then
  if SQLSTATE <> '42501' then raise; end if;
 end;
end $$;
-- Only the exact defined RPC roles have EXECUTE. Private tables have no external privileges.
do $$
begin
 if has_table_privilege('anon','pronto_private.loyalty_ledger','SELECT')
   or has_table_privilege('authenticated','pronto_private.loyalty_ledger','SELECT') then
   raise exception 'private ledger exposed'; end if;
 if has_function_privilege('anon',
  'public.pronto_restaurant_loyalty(uuid,uuid,text,jsonb)','EXECUTE') then
   raise exception 'anonymous staff access'; end if;
 if not has_function_privilege('anon',
  'public.pronto_restaurant_guest_loyalty(uuid,text,text,jsonb)','EXECUTE') then
   raise exception 'guest capability unavailable'; end if;
end $$;
rollback;
