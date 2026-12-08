-- Dedicated independent member, granting seven non-expiring points for two competing holds.
insert into pronto_private.loyalty_members
(id,business_id,phone_normalized,display_name,verified_at,verified_by)
values('aaaaaaaa-7777-4777-8777-aaaaaaaaaaaa',
'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','+258841234998',
'Cliente Concorrente',now(),'11111111-1111-4111-8111-111111111111');
insert into public.pronto_sales(id,business_id,branch_id,status,total_cents)
values('aaaaaaaa-8888-4888-8888-aaaaaaaaaaaa',
'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb','completed',700);
insert into pronto_private.restaurant_tabs(id,business_id,branch_id,table_id)
values('aaaaaaaa-9999-4999-8999-aaaaaaaaaaaa',
'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb',gen_random_uuid());
insert into pronto_private.loyalty_visits
(id,business_id,branch_id,member_id,tab_id,sale_id,paid_at,eligible_cents)
values('aaaaaaaa-aaaa-4aaa-8aaa-111111111111',
'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
'aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb',
'aaaaaaaa-7777-4777-8777-aaaaaaaaaaaa',
'aaaaaaaa-9999-4999-8999-aaaaaaaaaaaa',
'aaaaaaaa-8888-4888-8888-aaaaaaaaaaaa',now(),700);
insert into pronto_private.loyalty_ledger
(business_id,member_id,kind,points_delta,rule_version_id,completed_visit_id,source_visits)
values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
'aaaaaaaa-7777-4777-8777-aaaaaaaaaaaa','grant',7,
'aaaaaaaa-2222-4222-8222-aaaaaaaaaaaa',
'aaaaaaaa-aaaa-4aaa-8aaa-111111111111',
array['aaaaaaaa-aaaa-4aaa-8aaa-111111111111'::uuid]);
insert into pronto_private.loyalty_rewards
(id,business_id,branch_id,name,kind,points_cost,enabled)
values('aaaaaaaa-bbbb-4bbb-8bbb-aaaaaaaaaaaa',
'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
'aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb','Beneficio concorrencia',
'benefit',5,true);

insert into pronto_private.restaurant_tabs(id,business_id,branch_id,table_id)
values('aaaaaaaa-eeee-4eee-8eee-aaaaaaaaaaaa',
'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
'aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb',gen_random_uuid());
