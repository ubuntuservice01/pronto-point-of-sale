-- PostgreSQL disposable fixture only. Two distinct customers in one tab.
begin;
set local request.method='POST';
select set_config('pronto.test_uid','11111111-1111-4111-8111-111111111111',true);
select set_config('pronto.test_role','owner',true);
select set_config('pronto.test_company_scope','true',true);
do $seed$
declare b uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 f uuid:='aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb';
 tab_id uuid:='aaaa1111-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; tbl uuid:=gen_random_uuid(); slug uuid:=gen_random_uuid();
begin
 perform public.pronto_restaurant_loyalty(b,f,'configure','{"enabled":true}');
 insert into pronto_private.restaurant_tabs(id,business_id,branch_id,table_id) values(tab_id,b,f,tbl);
 insert into pronto_private.restaurant_table_qr(table_id,business_id,branch_id,slug) values(tbl,b,f,slug);
 insert into pronto_private.restaurant_guest_sessions(id,business_id,branch_id,table_id,tab_id,qr_slug,token_hash,credential_rotated,reference,status,expires_at)
 values('aaaa2222-aaaa-4aaa-8aaa-aaaaaaaaaaaa',b,f,tbl,tab_id,slug,extensions.digest('fixture-A','sha256'),true,'AAAABBBB','authorized',now()+interval '1 hour'),
 ('aaaa3333-aaaa-4aaa-8aaa-aaaaaaaaaaaa',b,f,tbl,tab_id,slug,extensions.digest('fixture-B','sha256'),true,'AAAACCCC','authorized',now()+interval '1 hour');
 insert into pronto_private.restaurant_guest_profiles(session_id,name,phone)
 values('aaaa2222-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Synthetic A','+258841230001'),('aaaa3333-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Synthetic B','+258841230002');
end $seed$;
commit;
