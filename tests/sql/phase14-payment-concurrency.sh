#!/usr/bin/env bash
# Run only on a freshly created disposable CI database.
set -euo pipefail
[[ "${PHASE14_DISPOSABLE:-}" == yes ]]
export PGPASSWORD=postgres
psql_ci() { psql -X -h 127.0.0.1 -p 54322 -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
psql_ci -q <<'SQL'
insert into auth.users(id,email,is_anonymous) values
 ('14300000-0000-4000-8000-000000000001','phase14-owner@example.test',false),
 ('14300000-0000-4000-8000-000000000002','phase14-cashier@example.test',false);
insert into public.pronto_businesses(id,name,business_type) values('14300000-0000-4000-8000-000000000003','Phase14 payment concurrency','restaurant');
insert into public.pronto_branches(id,business_id,name) values('14300000-0000-4000-8000-000000000004','14300000-0000-4000-8000-000000000003','Fixture');
insert into public.pronto_plans(id,name,price_cents,duration_days) values('14300000-0000-4000-8000-000000000005','Phase14 concurrency plan',0,2);
insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values('14300000-0000-4000-8000-000000000003','14300000-0000-4000-8000-000000000005',now()+interval '1 day');
insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values
 ('14300000-0000-4000-8000-000000000003','14300000-0000-4000-8000-000000000001','owner',null),
 ('14300000-0000-4000-8000-000000000003','14300000-0000-4000-8000-000000000002','cashier',array['14300000-0000-4000-8000-000000000004'::uuid]);
insert into public.pronto_products(id,business_id,branch_id,code,name,unit,price_cents,stock) values('14300000-0000-4000-8000-000000000006','14300000-0000-4000-8000-000000000003','14300000-0000-4000-8000-000000000004','PHASE14-RACE','Fixture item','un',1000,10);
insert into public.pronto_batches(business_id,product_id,lot_number,qty) values('14300000-0000-4000-8000-000000000003','14300000-0000-4000-8000-000000000006','RACE',10);
create schema phase14_fixture;
create table phase14_fixture.payments (scenario int primary key, payload jsonb not null);
begin;
set local request.method='POST';
do $test$
declare b uuid:='14300000-0000-4000-8000-000000000003'; f uuid:='14300000-0000-4000-8000-000000000004'; p uuid:='14300000-0000-4000-8000-000000000006'; cash uuid; t uuid; item uuid; q jsonb; payload jsonb; n int;
begin
 set local role authenticated;
 perform set_config('request.jwt.claim.sub','14300000-0000-4000-8000-000000000001',true);
 cash:=(public.pronto_cash_control('open',jsonb_build_object('business_id',b,'branch_id',f,'device_id','Phase14 concurrent checkout','opening_cash_cents',0))->>'session_id')::uuid;
 for n in 1..2 loop
  t:=(public.pronto_restaurant_action('tab_open',jsonb_build_object('business_id',b,'branch_id',f,'operation_id',gen_random_uuid(),'customer_label','Race '||n))->>'id')::uuid;
  item:=gen_random_uuid();
  perform public.pronto_restaurant_action('item_add',jsonb_build_object('business_id',b,'branch_id',f,'tab_id',t,'operation_id',item,'product_id',p,'quantity','1','send_to_kitchen',false));
  perform public.pronto_restaurant_action('counter_deliver',jsonb_build_object('business_id',b,'branch_id',f,'tab_id',t,'item_id',item));
  q:=public.pronto_restaurant_checkout(b,f,t,'quote');
  if q->>'can_pay' is distinct from 'true' then raise exception 'fixture quote not payable'; end if;
  payload:=jsonb_build_object('business_id',b,'branch_id',f,'tab_id',t,'operation_id',gen_random_uuid(),'method','cash','cash_received_cents',1000,'expected_total_cents',1000,'session_id',cash,'quote_fingerprint',q->>'fingerprint');
  reset role;
  insert into phase14_fixture.payments values(n,payload);
  set local role authenticated;
 end loop;
 reset role;
end $test$;
commit;
SQL
# Each run deliberately holds A's transaction open until B attempts the same tab.
# A commits once; B retries exactly or tries a different operation key.
for n in 1 2; do
 payload=$(psql_ci -Atc "select payload::text from phase14_fixture.payments where scenario=$n")
 other="$payload"
 if [[ "$n" == 2 ]]; then
  other=$(psql_ci -Atc "select (payload||jsonb_build_object('operation_id',gen_random_uuid()))::text from phase14_fixture.payments where scenario=2")
 fi
 PGAPPNAME=phase14-pay-a psql_ci -q -At -v pay="$payload" >"$tmp/a" 2>&1 <<'SQL' &
begin;
set local role authenticated;
set local request.method='POST';
set local statement_timeout='25s';
select set_config('request.jwt.claim.sub','14300000-0000-4000-8000-000000000001',true);
select public.pronto_restaurant_action('tab_pay',:'pay'::jsonb);
select pg_sleep(8);
commit;
SQL
 a=$!
 ready=0
 for i in $(seq 1 30); do
  if [[ "$(psql_ci -Atc "select count(*) from pg_stat_activity where application_name='phase14-pay-a' and wait_event='PgSleep'")" == 1 ]]; then ready=1; break; fi
  sleep 0.2
 done
 [[ "$ready" == 1 ]] || { cat "$tmp/a"; exit 1; }
 PGAPPNAME=phase14-pay-b psql_ci -q -At -v pay="$other" >"$tmp/b" 2>&1 <<'SQL' &
begin;
set local role authenticated;
set local request.method='POST';
set local statement_timeout='25s';
select set_config('request.jwt.claim.sub','14300000-0000-4000-8000-000000000001',true);
select public.pronto_restaurant_action('tab_pay',:'pay'::jsonb);
commit;
SQL
 b=$!
 overlap=0
 for i in $(seq 1 20); do
  if [[ "$(psql_ci -Atc "select count(*) from pg_stat_activity where application_name='phase14-pay-b' and wait_event_type='Lock'")" == 1 ]]; then overlap=1; break; fi
  sleep 0.2
 done
 wait "$a" || { cat "$tmp/a"; exit 1; }
 [[ "$overlap" == 1 ]] || { cat "$tmp/b"; echo 'No observed lock contention'; exit 1; }
 if [[ "$n" == 1 ]]; then
  wait "$b" || { cat "$tmp/b"; exit 1; }
  grep -Eq '"duplicate":[[:space:]]*true' "$tmp/b"
 else
  if wait "$b"; then
   # A different key must never be silently accepted as a second payment.
   cat "$tmp/b"; echo 'Different payment key unexpectedly succeeded'; exit 1
  fi
  # Do not mistake infrastructure errors, deadlocks or timeouts for fraud protection.
  grep -Eq 'ERROR:.*(restaurant_.*(paid|closed|state|conflict)|idempotency_conflict|tab_(paid|closed|not_open))' "$tmp/b" || { cat "$tmp/b"; exit 1; }
 fi
done
psql_ci -q <<'SQL'
do $verify$
declare b uuid:='14300000-0000-4000-8000-000000000003'; p uuid:='14300000-0000-4000-8000-000000000006';
begin
 if (select count(*) from public.pronto_sales where business_id=b)<>2
 or (select coalesce(sum(total_cents),0) from public.pronto_sales where business_id=b)<>2000
 or (select count(*) from pronto_private.restaurant_tabs where business_id=b and state='paid')<>2
 or (select stock from public.pronto_products where id=p) is distinct from 8::numeric
 or (select coalesce(sum(qty),0) from public.pronto_batches where product_id=p)<>8
 or (select coalesce(sum(qty_delta),0) from public.pronto_stock_movements where business_id=b and kind='sale')<>-2
 or (select coalesce(sum(a.amount_cents),0) from public.pronto_payment_allocations a join public.pronto_sales s on s.id=a.sale_id where s.business_id=b)<>2000
 then raise exception 'phase14 concurrent payment reconciliation failed'; end if;
end $verify$;
SQL
echo 'Phase14 simultaneous payment replay and competing keys reconciled'
