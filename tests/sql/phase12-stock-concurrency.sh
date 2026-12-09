#!/usr/bin/env bash
# Disposable CI only. Two independent psql sessions must overlap.
set -euo pipefail
: "${PHASE12_DISPOSABLE:?Set only for a disposable CI database}"
[[ "$PHASE12_DISPOSABLE" == yes ]]
export PGPASSWORD=postgres
psql_ci() { psql -X -h 127.0.0.1 -p 54322 -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
psql_ci -q <<'SQL'
insert into auth.users(id,email,is_anonymous) values
 ('12000000-0000-4000-8000-000000000001','phase12-owner@example.test',false),
 ('12000000-0000-4000-8000-000000000002','phase12-cashier@example.test',false);
insert into public.pronto_businesses(id,name,business_type) values('12000000-0000-4000-8000-000000000003','Phase 12 concurrency fixture','restaurant');
insert into public.pronto_branches(id,business_id,name) values
 ('12000000-0000-4000-8000-000000000004','12000000-0000-4000-8000-000000000003','Origin'),
 ('12000000-0000-4000-8000-000000000005','12000000-0000-4000-8000-000000000003','Destination');
insert into public.pronto_plans(id,name,price_cents,duration_days) values('12000000-0000-4000-8000-000000000006','Phase 12 concurrency plan',0,2);
insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values('12000000-0000-4000-8000-000000000003','12000000-0000-4000-8000-000000000006',now()+interval '1 day');
insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values
 ('12000000-0000-4000-8000-000000000003','12000000-0000-4000-8000-000000000001','owner',null),
 ('12000000-0000-4000-8000-000000000003','12000000-0000-4000-8000-000000000002','cashier',array['12000000-0000-4000-8000-000000000004'::uuid]);
insert into public.pronto_products(id,business_id,branch_id,code,name,unit,price_cents,stock) values('12000000-0000-4000-8000-000000000007','12000000-0000-4000-8000-000000000003','12000000-0000-4000-8000-000000000004','PHASE12','Last unit','un',1000,1);
insert into public.pronto_batches(business_id,product_id,lot_number,qty) values('12000000-0000-4000-8000-000000000003','12000000-0000-4000-8000-000000000007','LAST',1);
begin;
set local role authenticated;
set local request.method='POST';
select set_config('request.jwt.claim.sub','12000000-0000-4000-8000-000000000001',true);
select public.pronto_restaurant_action('tab_open','{"business_id":"12000000-0000-4000-8000-000000000003","branch_id":"12000000-0000-4000-8000-000000000004","operation_id":"12000000-0000-4000-8000-000000000008","customer_label":"A"}');
select public.pronto_restaurant_action('tab_open','{"business_id":"12000000-0000-4000-8000-000000000003","branch_id":"12000000-0000-4000-8000-000000000004","operation_id":"12000000-0000-4000-8000-000000000009","customer_label":"B"}');
commit;
SQL
# Session A holds the reservation transaction open; B starts while A holds the lock.
PGAPPNAME=phase12-reservation-a psql_ci -q >"$tmp/a" 2>&1 <<'SQL' &
begin;
set local role authenticated;
set local request.method='POST';
set local statement_timeout='20s';
select set_config('request.jwt.claim.sub','12000000-0000-4000-8000-000000000001',true);
select public.pronto_restaurant_action('item_add','{"business_id":"12000000-0000-4000-8000-000000000003","branch_id":"12000000-0000-4000-8000-000000000004","tab_id":"12000000-0000-4000-8000-000000000008","operation_id":"12000000-0000-4000-8000-000000000010","product_id":"12000000-0000-4000-8000-000000000007","quantity":"1","send_to_kitchen":false}');
select pg_sleep(8);
commit;
SQL
a=$!
ready=0
for i in $(seq 1 30); do
 if [[ "$(psql_ci -Atc "select count(*) from pg_stat_activity where application_name='phase12-reservation-a' and wait_event='PgSleep'")" == 1 ]]; then ready=1; break; fi
 sleep 0.2
done
[[ "$ready" == 1 ]] || { cat "$tmp/a"; exit 1; }
PGAPPNAME=phase12-reservation-b psql_ci -q >"$tmp/b" 2>&1 <<'SQL' &
begin;
set local role authenticated;
set local request.method='POST';
set local statement_timeout='20s';
select set_config('request.jwt.claim.sub','12000000-0000-4000-8000-000000000002',true);
select public.pronto_restaurant_action('item_add','{"business_id":"12000000-0000-4000-8000-000000000003","branch_id":"12000000-0000-4000-8000-000000000004","tab_id":"12000000-0000-4000-8000-000000000009","operation_id":"12000000-0000-4000-8000-000000000011","product_id":"12000000-0000-4000-8000-000000000007","quantity":"1","send_to_kitchen":false}');
commit;
SQL
b=$!
overlap=0
for i in $(seq 1 20); do
 if [[ "$(psql_ci -Atc "select count(*) from pg_stat_activity where application_name='phase12-reservation-b' and wait_event_type='Lock'")" == 1 ]]; then overlap=1; break; fi
 sleep 0.2
done
wait "$a" || { cat "$tmp/a"; exit 1; }
if wait "$b"; then cat "$tmp/b"; echo 'Both reservations succeeded'; exit 1; fi
[[ "$overlap" == 1 ]] && grep -q restaurant_order_unavailable "$tmp/b"
# Verify actual transfer API rejects reserved stock; cancellation then permits a transfer.
psql_ci -q <<'SQL'
begin;
set local request.method='POST';
do $test$
declare b uuid:='12000000-0000-4000-8000-000000000003'; f uuid:='12000000-0000-4000-8000-000000000004'; dest uuid:='12000000-0000-4000-8000-000000000005';
 p uuid:='12000000-0000-4000-8000-000000000007'; t uuid:='12000000-0000-4000-8000-000000000008'; item uuid:='12000000-0000-4000-8000-000000000010'; transfer uuid; payload jsonb;
begin
 if (select count(*) from pronto_private.restaurant_tab_items where product_id=p)<>1 or (select stock from public.pronto_products where id=p)<>1 then raise exception 'Concurrent reservation reconciliation failed'; end if;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub','12000000-0000-4000-8000-000000000001',true);
 payload:=jsonb_build_object('business_id',b,'source_branch_id',f,'target_branch_id',dest,'idempotency_key',gen_random_uuid(),'reason','Fixture transfer','items',jsonb_build_array(jsonb_build_object('product_id',p,'quantity','1')));
 begin
  perform public.pronto_transfer_action('send',payload);
  set constraints restaurant_reserved_stock_after_movement immediate;
  raise exception 'Reserved stock transferred';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_stock_reserved' then raise; end if; end;
 -- A genuine physical loss must remain recordable even if a reservation exists.
 declare revision_before integer; adjustment jsonb; restore jsonb;
 begin
  select revision into revision_before from public.pronto_products where id=p;
  adjustment:=public.pronto_inventory_action('inventory_adjust',jsonb_build_object('business_id',b,'branch_id',f,'product_id',p,
   'expected_revision',revision_before,'delta',-1,'reason','Fixture physical loss'));
  if (adjustment->>'stock')::numeric is distinct from 0::numeric then raise exception 'Physical loss was not recorded'; end if;
  begin
   perform public.pronto_restaurant_action('item_add',jsonb_build_object('business_id',b,'branch_id',f,
    'tab_id','12000000-0000-4000-8000-000000000009','operation_id',gen_random_uuid(),'product_id',p,'quantity','1','send_to_kitchen',false));
   raise exception 'New reservation accepted after physical loss';
  exception when invalid_parameter_value then if sqlerrm<>'restaurant_order_unavailable' then raise; end if; end;
  reset role;
  if not exists(select 1 from pronto_private.restaurant_tab_items where id=item and counter_status='pending')
   or (select coalesce(sum(qty),0) from public.pronto_batches where product_id=p)<>0
   or not exists(select 1 from public.pronto_audit_events ae where ae.business_id=b and ae.event='inventory.inventory_adjust'
    and ae.payload->>'product_id'=p::text and ae.payload->>'reason'='Fixture physical loss')
   then raise exception 'Loss did not preserve reservation or audit integrity'; end if;
  set local role authenticated;
  restore:=public.pronto_inventory_action('inventory_count',jsonb_build_object('business_id',b,'branch_id',f,'product_id',p,
   'expected_revision',(adjustment->>'revision')::integer,'counted_qty',1,'reason','Fixture inventory recount'));
  if (restore->>'stock')::numeric is distinct from 1::numeric then raise exception 'Inventory recount failed'; end if;
 end;
 perform public.pronto_restaurant_action('counter_cancel',jsonb_build_object('business_id',b,'branch_id',f,'tab_id',t,'item_id',item,'reason','Fixture cancellation'));
 transfer:=(public.pronto_transfer_action('send',payload)->>'transfer_id')::uuid;
 set constraints restaurant_reserved_stock_after_movement immediate;
 if transfer is null then raise exception 'Released stock transfer failed'; end if;
 perform public.pronto_transfer_action('cancel',jsonb_build_object('business_id',b,'transfer_id',transfer));
 reset role;
 if (select stock from public.pronto_products where id=p)<>1 or (select sum(qty) from public.pronto_batches where product_id=p)<>1 then raise exception 'Transfer cancellation did not restore stock'; end if;
end $test$;
rollback;
SQL
echo 'Concurrent reservation, transfer rollback and physical inventory reconciliation passed'
