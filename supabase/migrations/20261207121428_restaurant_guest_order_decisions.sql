-- Phase 06: counter decisions materialize the existing tab items atomically.
-- The following migration integrates payment; this file creates no sale and
-- deducts no stock. Digital quantities/prices remain immutable server snapshots.
alter table pronto_private.restaurant_guest_orders
 drop constraint restaurant_guest_orders_status_check,
 add constraint restaurant_guest_orders_status_check
  check(status in ('pending','accepted','partially_accepted','rejected')),
 add column revision integer not null default 1 check(revision>0),
 add column decision_key uuid,
 add column decision_hash bytea check(decision_hash is null or octet_length(decision_hash)=32),
 add column decided_at timestamptz,
 add column decided_by uuid references auth.users(id),
 add column decision_reason text check(decision_reason is null or length(decision_reason) between 3 and 180),
 add column accepted_lines integer[] not null default '{}',
 add column accepted_total_cents bigint not null default 0 check(accepted_total_cents between 0 and 999999999),
 add column decision_fiscal_snapshot jsonb not null default '{}' check(jsonb_typeof(decision_fiscal_snapshot)='object'),
 add constraint restaurant_guest_order_decision_check check(
  (status='pending' and decision_key is null and decision_hash is null and decided_at is null
   and decided_by is null and decision_reason is null and cardinality(accepted_lines)=0 and accepted_total_cents=0)
  or (status<>'pending' and decision_key is not null and decision_hash is not null
   and decided_at is not null and decided_by is not null
   and ((status='accepted' and cardinality(accepted_lines)=jsonb_array_length(items) and accepted_total_cents=total_cents)
    or (status='partially_accepted' and cardinality(accepted_lines)>0
      and cardinality(accepted_lines)<jsonb_array_length(items) and accepted_total_cents>0 and decision_reason is not null)
    or (status='rejected' and cardinality(accepted_lines)=0 and accepted_total_cents=0 and decision_reason is not null))));
create unique index restaurant_guest_order_decision_key
 on pronto_private.restaurant_guest_orders(business_id,branch_id,decision_key) where decision_key is not null;
create unique index restaurant_guest_orders_tab_scope on pronto_private.restaurant_guest_orders(id,tab_id);
create index restaurant_guest_orders_decider on pronto_private.restaurant_guest_orders(decided_by);

alter table pronto_private.restaurant_tab_items
 add column guest_order_id uuid,
 add column guest_line_index integer,
 add column service_sector text check(service_sector in ('kitchen','bar')),
 add column kitchen_ready_at timestamptz,
 add constraint restaurant_guest_tab_item_scope foreign key(guest_order_id,tab_id)
  references pronto_private.restaurant_guest_orders(id,tab_id),
 add constraint restaurant_guest_tab_item_shape check(
  (guest_order_id is null and guest_line_index is null and service_sector is null)
  or (guest_order_id is not null and guest_line_index is not null and guest_line_index between 0 and 19 and service_sector is not null)),
 add constraint restaurant_guest_tab_item_unique unique(guest_order_id,guest_line_index);
create index restaurant_guest_tab_item_fk on pronto_private.restaurant_tab_items(guest_order_id,tab_id);
create index restaurant_tab_item_demand on pronto_private.restaurant_tab_items(product_id,tab_id)
 where counter_status is distinct from 'cancelled';
update pronto_private.restaurant_tab_items set kitchen_ready_at=kitchen_updated_at
 where kitchen_status='ready' and kitchen_ready_at is null;

create function pronto_private.restaurant_guest_item_guard()
returns trigger language plpgsql security invoker set search_path='' as $$
declare t pronto_private.restaurant_tabs%rowtype; role text;
begin
 if old.guest_order_id is null then
  if new.guest_order_id is not null or new.guest_line_index is not null or new.service_sector is not null then
   raise exception 'restaurant_digital_item_immutable' using errcode='22023'; end if;
  if old.kitchen_status='preparing' and new.kitchen_status='ready' then new.kitchen_ready_at:=now(); end if;
  return new;
 end if;
 perform pronto_private.restaurant_guest_require_post();
 if (new.guest_order_id,new.guest_line_index,new.tab_id,new.product_id,new.product_name,new.quantity,new.unit,
     new.added_by,new.added_at,new.kitchen_note,new.service_sector)
  is distinct from
    (old.guest_order_id,old.guest_line_index,old.tab_id,old.product_id,old.product_name,old.quantity,old.unit,
     old.added_by,old.added_at,old.kitchen_note,old.service_sector) then
  raise exception 'restaurant_digital_item_immutable' using errcode='22023'; end if;
 select * into t from pronto_private.restaurant_tabs where id=old.tab_id;
 role:=pronto_private.active_member_role(t.business_id);
 if auth.uid() is null or coalesce(role,'') not in ('owner','manager','cashier','comanda','kitchen')
  or not pronto_private.branch_allowed(t.business_id,t.branch_id) or t.state<>'open' then
  raise exception 'restaurant_access_denied' using errcode='42501'; end if;
 if role='kitchen' and old.service_sector<>'kitchen' then
  raise exception 'kitchen_access_denied' using errcode='42501'; end if;
 if new.counter_status is distinct from old.counter_status then
  if role='kitchen' then raise exception 'restaurant_access_denied' using errcode='42501'; end if;
  if new.counter_status='delivered' and old.counter_status='pending' then
   if old.kitchen_status<>'ready' then
    raise exception 'restaurant_delivery_not_ready' using errcode='22023'; end if;
   new.delivered_at:=now();new.delivered_by:=auth.uid();
  elsif new.counter_status='cancelled' and old.counter_status='pending' then
   if role not in ('owner','manager') or old.kitchen_status not in ('queued','preparing') then
    raise exception 'restaurant_cancel_requires_review' using errcode='22023'; end if;
   new.kitchen_status:='cancelled';new.kitchen_updated_at:=now();new.kitchen_updated_by:=auth.uid();
  elsif new.counter_status='cancel_review' and old.counter_status='delivered' then
   null; -- Existing counter cancellation records the reason and waits for management.
  elsif old.counter_status='cancel_review' and new.counter_status in ('cancelled','delivered') then
   if role not in ('owner','manager') then raise exception 'restaurant_access_denied' using errcode='42501'; end if;
   if new.counter_status='cancelled' then
    new.kitchen_status:='cancelled';new.kitchen_updated_at:=now();new.kitchen_updated_by:=auth.uid();
   end if;
  else
   raise exception 'restaurant_counter_invalid' using errcode='22023';
  end if;
 end if;
 if new.kitchen_status is distinct from old.kitchen_status then
  if role='comanda' then raise exception 'restaurant_access_denied' using errcode='42501'; end if;
  if (old.kitchen_status,new.kitchen_status) in (('queued','preparing'),('preparing','ready')) then
   if old.counter_status<>'pending' or new.counter_status<>'pending' then
    raise exception 'restaurant_invalid_kitchen_status' using errcode='22023'; end if;
   new.kitchen_updated_at:=now();new.kitchen_updated_by:=auth.uid();
   if new.kitchen_status='ready' then new.kitchen_ready_at:=now(); end if;
  elsif new.kitchen_status='cancelled' and new.counter_status='cancelled' and role in ('owner','manager') then
   if coalesce(length(btrim(new.cancel_reason)),0) not between 3 and 180 then
    raise exception 'restaurant_counter_reason_required' using errcode='22023'; end if;
  else raise exception 'restaurant_invalid_kitchen_status' using errcode='22023';
  end if;
 end if;
 if (new.kitchen_status,new.counter_status) is distinct from (old.kitchen_status,old.counter_status) then
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
  values(t.business_id,auth.uid(),'restaurant.guest_item_service',jsonb_build_object('branch_id',t.branch_id,
   'tab_id',t.id,'order_id',old.guest_order_id,'item_id',old.id,'sector',old.service_sector,
   'kitchen_status',new.kitchen_status,'counter_status',new.counter_status));
 end if;
 return new;
end $$;
revoke all on function pronto_private.restaurant_guest_item_guard() from public,anon,authenticated;
create trigger restaurant_digital_item_guard before update on pronto_private.restaurant_tab_items
 for each row execute function pronto_private.restaurant_guest_item_guard();

create or replace function pronto_private.restaurant_pending_order_state(o pronto_private.restaurant_guest_orders)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare s pronto_private.restaurant_guest_sessions%rowtype; t pronto_private.restaurant_tabs%rowtype;
 reason text; cancelled boolean:=false; result_items jsonb;
begin
 if o.status='pending' then
  select * into s from pronto_private.restaurant_guest_sessions where id=o.session_id;
  select * into t from pronto_private.restaurant_tabs where id=o.tab_id;
  if t.id is null or t.state<>'open' then reason:='tab_closed';cancelled:=true;
  elsif s.status<>'authorized' or not s.credential_rotated or s.expires_at<=now() then reason:='session_ended';cancelled:=true;
  elsif not exists(select 1 from pronto_private.restaurant_table_qr where table_id=o.table_id and slug=s.qr_slug and active) then
   reason:='qr_unavailable';cancelled:=true;
  elsif not exists(select 1 from public.pronto_businesses b join public.pronto_branches f on f.business_id=b.id
   where b.id=o.business_id and f.id=o.branch_id and b.status='active' and b.business_type='restaurant' and f.active) then reason:='branch_unavailable';
  elsif pronto_private.restaurant_premium_state(o.business_id,o.branch_id)<>'active' then reason:='premium_inactive';
  elsif t.bill_requested_at is not null then reason:='bill_requested';
  end if;
 end if;
 select jsonb_agg((item-'fiscal_snapshot')||jsonb_build_object(
  'line_index',ord-1,'decision_status',case when o.status='pending' then 'pending'
   when (ord-1)::int=any(o.accepted_lines) then 'accepted' else 'rejected' end,
  'service_status',case when i.counter_status='cancelled' then 'cancelled'
   when i.delivered_at is not null then 'delivered' else i.kitchen_status end,
  'preparing_at',i.kitchen_started_at,'ready_at',i.kitchen_ready_at,'delivered_at',i.delivered_at,
  'cancelled_at',case when i.counter_status='cancelled' then coalesce(i.cancel_reviewed_at,i.cancel_requested_at,i.kitchen_updated_at) end)
  order by ord) into result_items
 from jsonb_array_elements(o.items) with ordinality as x(item,ord)
 left join pronto_private.restaurant_tab_items i on i.guest_order_id=o.id and i.guest_line_index=(ord-1)::int;
 return jsonb_build_object('id',o.id,'key',o.request_key,
  'status',case when cancelled then 'cancelled' else o.status end,
  'actionable',o.status='pending' and reason is null,'invalid_reason',reason,
  'created_at',o.created_at,'menu_revision',o.menu_revision,'revision',o.revision,
  'decided_at',o.decided_at,'reason',o.decision_reason,
  'accepted_total_cents',case when o.status<>'pending' then o.accepted_total_cents end,
  'items',result_items,'total_cents',o.total_cents,'duplicate',false);
end $$;

create function pronto_private.restaurant_guest_order_staff_state(o pronto_private.restaurant_guest_orders)
returns jsonb language sql stable security invoker set search_path='' as $$
 select state||jsonb_build_object('session_id',o.session_id,'table_id',o.table_id,'table_name',t.name,
  'reference',s.reference,'customer_name',o.customer_name,'phone_masked','•••• '||right(o.phone,4),'verified',false,
  'decision_key',o.decision_key,'can_reject',o.status='pending' and state->>'status'='pending',
  'tab_id',o.tab_id,
  'items',(select jsonb_agg(item||jsonb_build_object('tab_item_id',i.id) order by ord)
   from jsonb_array_elements(state->'items') with ordinality as x(item,ord)
   left join pronto_private.restaurant_tab_items i on i.guest_order_id=o.id and i.guest_line_index=(ord-1)::int))
 from pronto_private.restaurant_tables t join pronto_private.restaurant_guest_sessions s on s.id=o.session_id
 cross join lateral (select pronto_private.restaurant_pending_order_state(o) as state) snapshot
 where t.id=o.table_id
$$;
revoke all on function pronto_private.restaurant_guest_order_staff_state(pronto_private.restaurant_guest_orders) from public,anon,authenticated;

create or replace function public.pronto_restaurant_guest_order_queue(p_business uuid,p_branch uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; total_rows bigint; pending bigint;
begin
 perform pronto_private.restaurant_counter_role(p_business,p_branch);
 with scoped as materialized (
  select o.*,pronto_private.restaurant_guest_order_staff_state(o) snapshot
   from pronto_private.restaurant_guest_orders o where business_id=p_business and branch_id=p_branch
    and created_at>now()-interval '24 hours'
 ), page as (
  select * from scoped order by (snapshot->>'status'='pending') desc,created_at,id limit 500
 )
 select coalesce((select jsonb_agg(p.snapshot order by (p.snapshot->>'status'='pending') desc,p.created_at,p.id)
  from page p),'[]'::jsonb),(select count(*) from scoped),(select count(*) from scoped where snapshot->>'status'='pending')
 into result,total_rows,pending;
 return jsonb_build_object('orders',result,'pending_count',pending,'visible_count',jsonb_array_length(result),'truncated',total_rows>500);
end $$;

create function public.pronto_restaurant_guest_order_lookup(p_business uuid,p_branch uuid,p_order uuid,p_key uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o pronto_private.restaurant_guest_orders%rowtype;
begin
 perform pronto_private.restaurant_guest_require_post();
 perform pronto_private.restaurant_counter_role(p_business,p_branch);
 if p_key is null then raise exception 'restaurant_order_decision_invalid' using errcode='22023'; end if;
 select * into o from pronto_private.restaurant_guest_orders where id=p_order and business_id=p_business and branch_id=p_branch for share;
 if not found then raise exception 'restaurant_access_denied' using errcode='42501'; end if;
 return jsonb_build_object('order',pronto_private.restaurant_guest_order_staff_state(o),'matched',coalesce(o.decision_key=p_key,false));
end $$;
revoke all on function public.pronto_restaurant_guest_order_lookup(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_guest_order_lookup(uuid,uuid,uuid,uuid) to authenticated;

create function public.pronto_restaurant_guest_order_decide(p_business uuid,p_branch uuid,p_order uuid,p_revision integer,
 p_key uuid,p_accepted integer[],p_reason text,p_confirmed boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o pronto_private.restaurant_guest_orders%rowtype; s pronto_private.restaurant_guest_sessions%rowtype;
 t pronto_private.restaurant_tabs%rowtype; d pronto_private.restaurant_menu_drafts%rowtype; p public.pronto_products%rowtype;
 chosen integer[]; reason text:=nullif(btrim(p_reason),''); h bytea; n integer; idx integer; total bigint:=0;
 item jsonb; pub jsonb; old_pub jsonb; entry jsonb; original_entry jsonb; tax jsonb;
 fiscal_snapshot jsonb:='{}';
begin
 perform pronto_private.restaurant_guest_require_post();
 perform pronto_private.restaurant_counter_role(p_business,p_branch);
 if p_key is null or coalesce(p_revision,0)<1 or p_accepted is null
  or coalesce(array_ndims(p_accepted),1)<>1 or cardinality(p_accepted)>20
  or exists(select 1 from unnest(p_accepted) x where x is null or x<0 or x>19)
  or cardinality(p_accepted)<>(select count(distinct x) from unnest(p_accepted) x)
  or (reason is not null and (length(reason) not between 3 and 180 or reason ~ '[[:cntrl:]]')) then
  raise exception 'restaurant_order_decision_invalid' using errcode='22023'; end if;
 select coalesce(array_agg(x order by x),'{}'::integer[]) into chosen from unnest(p_accepted) x;
 h:=extensions.digest(jsonb_build_object('revision',p_revision,'accepted',chosen,'reason',reason,'confirmed',p_confirmed)::text,'sha256');
 select * into o from pronto_private.restaurant_guest_orders where id=p_order and business_id=p_business and branch_id=p_branch;
 if not found then raise exception 'restaurant_access_denied' using errcode='42501'; end if;
 -- Same order as submit/approval/QR change; tab comes before session/order/items.
 -- The branch lock serializes decision keys without affecting conventional POS.
 perform pg_advisory_xact_lock(hashtextextended('restaurant-orders:'||p_branch::text,0));
 perform 1 from public.pronto_businesses where id=p_business for share;
 perform 1 from public.pronto_branches where id=p_branch and business_id=p_business for share;
 perform 1 from pronto_private.restaurant_entitlements where business_id=p_business and branch_id=p_branch for share;
 perform 1 from pronto_private.restaurant_table_qr where table_id=o.table_id for update;
 select * into t from pronto_private.restaurant_tabs where id=o.tab_id for update;
 select * into s from pronto_private.restaurant_guest_sessions where id=o.session_id for update;
 select * into o from pronto_private.restaurant_guest_orders where id=p_order for update;
 if o.decision_key=p_key then
  if o.decision_hash<>h then raise exception 'restaurant_order_conflict' using errcode='40001'; end if;
  return pronto_private.restaurant_guest_order_staff_state(o)||jsonb_build_object('duplicate',true);
 end if;
 if o.status<>'pending' or o.revision<>p_revision
  or exists(select 1 from pronto_private.restaurant_guest_orders where business_id=p_business and branch_id=p_branch and decision_key=p_key) then
  raise exception 'restaurant_order_conflict' using errcode='40001'; end if;
 n:=jsonb_array_length(o.items);
 if exists(select 1 from unnest(chosen) x where x>=n)
  or (cardinality(chosen)<n and reason is null)
  or (cardinality(chosen)>0 and p_confirmed is not true) then
  raise exception 'restaurant_order_decision_invalid' using errcode='22023'; end if;
 if not pronto_private.restaurant_order_can_read(s) then
  raise exception 'restaurant_guest_unavailable' using errcode='42501'; end if;
 if cardinality(chosen)>0 then
  -- Acceptance stays unavailable until the atomic snapshot-aware checkout
  -- adapter in the next migration is installed. Rejection/lookup still work.
  if to_regprocedure('pronto_private.restaurant_guest_checkout_ready()') is null then
   raise exception 'restaurant_guest_checkout_unavailable' using errcode='22023'; end if;
  if pronto_private.restaurant_guest_checkout_ready() is not true then
   raise exception 'restaurant_guest_checkout_unavailable' using errcode='22023'; end if;
  perform pronto_private.restaurant_order_require_active(s);
  if t.bill_requested_at is not null then raise exception 'restaurant_bill_pending' using errcode='22023'; end if;
  if (select count(*) from pronto_private.restaurant_tab_items where tab_id=o.tab_id)+cardinality(chosen)>100 then
   raise exception 'restaurant_tab_item_limit' using errcode='22023'; end if;
  select * into d from pronto_private.restaurant_menu_drafts where business_id=p_business and branch_id=p_branch for share;
  select content into pub from pronto_private.restaurant_menu_publications
   where business_id=p_business and branch_id=p_branch and revision=d.published_revision;
  select content into old_pub from pronto_private.restaurant_menu_publications
   where business_id=p_business and branch_id=p_branch and revision=o.menu_revision;
  if pub is null or old_pub is null then raise exception 'restaurant_order_reconfirmation_required' using errcode='40001'; end if;
  perform 1 from public.pronto_products where business_id=p_business and branch_id=p_branch
   and id in(select (o.items->x->>'product_id')::uuid from unnest(chosen) x) order by id for share;
  perform 1 from public.pronto_fiscal_settings where business_id=p_business for share;
  perform 1 from public.pronto_fiscal_category_rules where business_id=p_business order by category for share;
  foreach idx in array chosen loop
   item:=o.items->idx;
   select * into p from public.pronto_products where id=(item->>'product_id')::uuid
    and business_id=p_business and branch_id=p_branch and active;
   select value into entry from jsonb_array_elements(pub->'items') where value->>'product_id'=item->>'product_id';
   select value into original_entry from jsonb_array_elements(old_pub->'items') where value->>'product_id'=item->>'product_id';
   if p.id is null or entry is null or not coalesce((entry->>'available')::boolean,false) then
    raise exception 'restaurant_order_unavailable' using errcode='22023'; end if;
   if p.unit<>item->>'unit' or p.name<>item->>'name' or p.price_cents<>(item->>'price_cents')::bigint
    or (not p.allow_fractional and (item->>'quantity')::numeric<>trunc((item->>'quantity')::numeric))
    or entry is distinct from original_entry then
    raise exception 'restaurant_order_reconfirmation_required' using errcode='40001'; end if;
   tax:=pronto_private.restaurant_guest_order_fiscal_fingerprint(p_business,p.id);
   if tax is distinct from item->'fiscal_snapshot' then
    raise exception 'restaurant_order_reconfirmation_required' using errcode='40001'; end if;
   fiscal_snapshot:=fiscal_snapshot||jsonb_build_object(p.id::text,tax);
   if pronto_private.restaurant_order_stock(p_business,p.id,p.stock)<
    (select sum((o.items->x->>'quantity')::numeric) from unnest(chosen) x where o.items->x->>'product_id'=p.id::text)
     +coalesce((select sum(i.quantity) from pronto_private.restaurant_tab_items i
       join pronto_private.restaurant_tabs pending_tab on pending_tab.id=i.tab_id
       where pending_tab.business_id=p_business and pending_tab.branch_id=p_branch and pending_tab.state='open'
        and i.product_id=p.id and i.counter_status is distinct from 'cancelled'),0) then
    raise exception 'restaurant_order_unavailable' using errcode='22023'; end if;
   total:=total+(item->>'line_total_cents')::bigint;
  end loop;
  foreach idx in array chosen loop
   item:=o.items->idx;
   insert into pronto_private.restaurant_tab_items(id,tab_id,product_id,product_name,quantity,unit,added_by,
    kitchen_status,kitchen_note,counter_status,guest_order_id,guest_line_index,service_sector)
   values(gen_random_uuid(),o.tab_id,(item->>'product_id')::uuid,item->>'name',(item->>'quantity')::numeric,item->>'unit',auth.uid(),
    'queued',nullif(item->>'note',''),'pending',o.id,idx,item->>'sector');
  end loop;
 end if;
 update pronto_private.restaurant_guest_orders set
  status=case when cardinality(chosen)=0 then 'rejected' when cardinality(chosen)=n then 'accepted' else 'partially_accepted' end,
  revision=revision+1,decision_key=p_key,decision_hash=h,decided_at=now(),decided_by=auth.uid(),
  decision_reason=reason,accepted_lines=chosen,accepted_total_cents=total,
  decision_fiscal_snapshot=fiscal_snapshot where id=o.id returning * into o;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(p_business,auth.uid(),'restaurant.guest_order_decided',jsonb_build_object('branch_id',p_branch,
  'order_id',o.id,'tab_id',o.tab_id,'status',o.status,'accepted_lines',chosen,'accepted_total_cents',total,
  'presence_confirmed',cardinality(chosen)>0 and p_confirmed,'reason',reason));
 return pronto_private.restaurant_guest_order_staff_state(o);
end $$;
revoke all on function public.pronto_restaurant_guest_order_decide(uuid,uuid,uuid,integer,uuid,integer[],text,boolean) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_guest_order_decide(uuid,uuid,uuid,integer,uuid,integer[],text,boolean) to authenticated;

-- Kitchen credentials cannot read or mutate bar work.
CREATE OR REPLACE FUNCTION pronto_private.kitchen_orders(p_business uuid, p_branch uuid, p_after_time timestamp with time zone, p_after_id uuid, p_today boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_allowed uuid[];
 v_date date:=(now() at time zone 'Africa/Maputo')::date;
 v_start timestamptz:=v_date::timestamp at time zone 'Africa/Maputo';
 v_end timestamptz:=(v_date+1)::timestamp at time zone 'Africa/Maputo';
begin
 perform pronto_private.require_kitchen(p_business);
 if (p_after_time is null)<>(p_after_id is null) then
  raise exception 'kitchen_cursor_invalid' using errcode='22023';
 end if;
 select allowed_branch_ids into v_allowed from public.pronto_memberships
 where business_id=p_business and user_id=(select auth.uid());
 if p_branch is not null and not exists(select 1 from public.pronto_branches b
  where b.id=p_branch and b.business_id=p_business and b.active and (v_allowed is null or b.id=any(v_allowed))) then
  raise exception 'kitchen_access_denied' using errcode='42501';
 end if;
 return (
  with allowed_branches as materialized (
   select b.id,b.name from public.pronto_branches b
   where b.business_id=p_business and b.active and (v_allowed is null or b.id=any(v_allowed))
  ), orders as not materialized (
   select i.id,i.tab_id,b.id as branch_id,b.name as branch_name,
    coalesce(m.name,t.customer_label) as order_label,i.product_name,i.quantity,i.unit,
    i.kitchen_note,i.service_sector,i.delivered_at,i.counter_status,
    case when i.guest_order_id is not null then 'qr' else 'staff' end as source,
    coalesce((select jsonb_agg(jsonb_build_object('name',e->>'name','quantity',e->'quantity') order by ord)
     from pronto_private.restaurant_guest_orders guest_order
     cross join lateral jsonb_array_elements(guest_order.items->i.guest_line_index->'extras') with ordinality ex(e,ord)
     where guest_order.id=i.guest_order_id),'[]'::jsonb) as extras,
    case when t.state='cancelled' or i.counter_status='cancelled'
     then 'cancelled' else i.kitchen_status end as kitchen_status,
    i.added_at,i.kitchen_started_at,
    coalesce(i.kitchen_ready_at,case when i.kitchen_status='ready' then i.kitchen_updated_at end) as kitchen_ready_at,
    case when i.kitchen_status='cancelled' then i.kitchen_updated_at
     when i.counter_status='cancelled' then coalesce(i.cancel_reviewed_at,i.cancel_requested_at)
     when t.state='cancelled' then t.closed_at end as kitchen_cancelled_at,
    i.cancel_reason
   from pronto_private.restaurant_tab_items i
   join pronto_private.restaurant_tabs t on t.id=i.tab_id and t.business_id=p_business
   join allowed_branches b on b.id=t.branch_id
   left join pronto_private.restaurant_tables m on m.id=t.table_id
   where (p_branch is null or t.branch_id=p_branch) and i.kitchen_status is not null and coalesce(i.service_sector,'kitchen')='kitchen'
    and (case when p_today then i.added_at>=v_start and i.added_at<v_end
     else t.state='open' and i.kitchen_status in ('queued','preparing')
      and i.counter_status is distinct from 'cancelled' end)
  ), page as materialized (
   select * from orders
   where p_after_time is null or (added_at,id)>(p_after_time,p_after_id)
   order by added_at,id limit 51
  )
  select jsonb_build_object(
   'branches',coalesce((select jsonb_agg(to_jsonb(b) order by b.name,b.id) from allowed_branches b),'[]'::jsonb),
   'orders',coalesce((select jsonb_agg(to_jsonb(p) order by p.added_at,p.id)
    from (select * from page order by added_at,id limit 50) p),'[]'::jsonb),
   'has_more',(select count(*)>50 from page),
   'date',case when p_today then v_date end,
   'counts',case when p_today then (
    select jsonb_build_object('total',count(*),
     'queued',count(*) filter (where kitchen_status='queued'),
     'preparing',count(*) filter (where kitchen_status='preparing'),
     'ready',count(*) filter (where kitchen_status='ready'),
     'cancelled',count(*) filter (where kitchen_status='cancelled'))
    from orders) end)
 );
end $function$;

CREATE OR REPLACE FUNCTION public.pronto_kitchen_update(p_business uuid, p_tab uuid, p_item uuid, p_status text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_branch uuid; v_previous text;
begin
 perform pronto_private.require_kitchen(p_business);
 select t.branch_id into v_branch from pronto_private.restaurant_tabs t
 where t.id=p_tab and t.business_id=p_business and t.state='open' for update;
 if not found or not pronto_private.branch_allowed(p_business,v_branch) or not exists(
  select 1 from public.pronto_branches b where b.id=v_branch and b.business_id=p_business and b.active) then
  raise exception 'kitchen_access_denied' using errcode='42501';
 end if;
 select i.kitchen_status into v_previous from pronto_private.restaurant_tab_items i
 where i.id=p_item and i.tab_id=p_tab and coalesce(i.service_sector,'kitchen')='kitchen' for update;
 if not found or v_previous is null or coalesce(p_status,'') not in ('preparing','ready') then
  raise exception 'restaurant_invalid_kitchen_status' using errcode='22023';
 end if;
 if p_status<>v_previous then
  if (v_previous,p_status) not in (('queued','preparing'),('preparing','ready')) then
   raise exception 'restaurant_invalid_kitchen_status' using errcode='22023';
  end if;
  update pronto_private.restaurant_tab_items set kitchen_status=p_status,
   kitchen_updated_by=(select auth.uid()),kitchen_updated_at=now() where id=p_item;
 end if;
 return jsonb_build_object('id',p_item,'status',p_status);
end $function$;


-- Digital delivery is also available to scoped comanda staff, without changing
-- the permissions of the legacy counter_deliver action.
create function public.pronto_restaurant_guest_item_deliver(p_business uuid,p_branch uuid,p_tab uuid,p_item uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t pronto_private.restaurant_tabs%rowtype; i pronto_private.restaurant_tab_items%rowtype;
begin
 perform pronto_private.restaurant_guest_require_post();
 perform pronto_private.restaurant_role(p_business,p_branch);
 select * into t from pronto_private.restaurant_tabs where id=p_tab and business_id=p_business and branch_id=p_branch for update;
 if not found then raise exception 'restaurant_access_denied' using errcode='42501'; end if;
 select * into i from pronto_private.restaurant_tab_items where id=p_item and tab_id=p_tab for update;
 if not found or i.guest_order_id is null then raise exception 'restaurant_access_denied' using errcode='42501'; end if;
 if i.counter_status='delivered' then
  return jsonb_build_object('id',i.id,'status','delivered','delivered_at',i.delivered_at,'duplicate',true);
 end if;
 if t.state<>'open' or i.kitchen_status<>'ready' or i.counter_status<>'pending' then
  raise exception 'restaurant_delivery_not_ready' using errcode='22023'; end if;
 update pronto_private.restaurant_tab_items set counter_status='delivered',delivered_at=now(),delivered_by=auth.uid()
  where id=i.id returning * into i;
 return jsonb_build_object('id',i.id,'status','delivered','delivered_at',i.delivered_at,'duplicate',false);
end $$;
revoke all on function public.pronto_restaurant_guest_item_deliver(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_guest_item_deliver(uuid,uuid,uuid,uuid) to authenticated;

