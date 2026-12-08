-- Disposable two-connection concurrency fixture. Never run in production.
insert into pronto_private.loyalty_programs(business_id,enabled)
values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
insert into pronto_private.loyalty_members
(id,business_id,phone_normalized,display_name,verified_at,verified_by)
values('aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa',
'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','+258841234999','Teste Concorrencia',now(),
'11111111-1111-4111-8111-111111111111');
insert into pronto_private.loyalty_rule_versions
(id,business_id,branch_id,rule_key,version,kind,min_spend_cents,visits_required,window_days,points,created_by)
values('aaaaaaaa-2222-4222-8222-aaaaaaaaaaaa',
'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb',
'aaaaaaaa-3333-4333-8333-aaaaaaaaaaaa',1,'visit',100,1,30,7,
'11111111-1111-4111-8111-111111111111');
insert into public.pronto_sales(id,business_id,branch_id,status,total_cents)
values('aaaaaaaa-4444-4444-8444-aaaaaaaaaaaa',
'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb','completed',700);
insert into pronto_private.restaurant_tabs(id,business_id,branch_id,table_id)
values('aaaaaaaa-5555-4555-8555-aaaaaaaaaaaa',
'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb',gen_random_uuid());
insert into pronto_private.loyalty_visits
(id,business_id,branch_id,member_id,tab_id,sale_id,paid_at,eligible_cents)
values('aaaaaaaa-6666-4666-8666-aaaaaaaaaaaa',
'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb',
'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa','aaaaaaaa-5555-4555-8555-aaaaaaaaaaaa',
'aaaaaaaa-4444-4444-8444-aaaaaaaaaaaa',now(),700);
insert into pronto_private.loyalty_ledger
(business_id,member_id,kind,points_delta,rule_version_id,completed_visit_id,source_visits)
values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa','grant',7,
'aaaaaaaa-2222-4222-8222-aaaaaaaaaaaa',
'aaaaaaaa-6666-4666-8666-aaaaaaaaaaaa',
array['aaaaaaaa-6666-4666-8666-aaaaaaaaaaaa'::uuid]);
update pronto_private.loyalty_point_lots
 set expires_at=now()-interval '1 day',granted_at=now()-interval '2 days'
 where member_id='aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
