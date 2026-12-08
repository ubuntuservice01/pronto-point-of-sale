-- Candidate only. No production reward activation, fiscal release or gift delivery.
-- One indivisible unit from the reviewed original lot; reserve atomically with FIFO points.
create table pronto_private.loyalty_offer_stock_holds (
 redemption_id uuid primary key references pronto_private.loyalty_redemptions(id) on delete restrict,
 business_id uuid not null references public.pronto_businesses(id),
 branch_id uuid not null,
 reward_id uuid not null,
 review_version integer not null,
 product_id uuid not null,
 batch_id uuid not null references public.pronto_batches(id) on delete restrict,
 quantity integer not null default 1 check(quantity=1),
 status text not null default 'reserved' check(status in ('reserved','released')),
 created_at timestamptz not null default now(),
 released_at timestamptz,
 check((status='reserved' and released_at is null) or (status='released' and released_at is not null)),
 foreign key(reward_id,review_version) references pronto_private.loyalty_offer_fiscal_reviews(reward_id,version),
 foreign key(business_id,branch_id) references public.pronto_branches(business_id,id),
 foreign key(business_id,product_id) references public.pronto_products(business_id,id)
);
alter table pronto_private.loyalty_offer_stock_holds enable row level security;
revoke all on pronto_private.loyalty_offer_stock_holds from public,anon,authenticated;
create index loyalty_offer_holds_product on pronto_private.loyalty_offer_stock_holds(product_id) where status='reserved';
create index loyalty_offer_holds_batch on pronto_private.loyalty_offer_stock_holds(batch_id) where status='reserved';

-- Guard stock mutation by every existing product/lot writer, including ordinary POS.
-- A reserved lot is not available to ordinary sales, transfers or adjustments.
create function pronto_private.loyalty_offer_guard_product()
returns trigger language plpgsql security definer set search_path to '' as $fn$
declare held bigint;
begin
 select coalesce(sum(quantity),0) into held from pronto_private.loyalty_offer_stock_holds
  where product_id=old.id and status='reserved';
 if held>0 then
  if tg_op='DELETE' then raise exception 'loyalty_offer_stock_reserved' using errcode='23514'; end if;
  if new.stock<held or new.business_id is distinct from old.business_id or new.branch_id is distinct from old.branch_id
   or new.id is distinct from old.id or not new.active or new.unit is distinct from old.unit
   or new.allow_fractional is distinct from old.allow_fractional or new.price_cents is distinct from old.price_cents
   or new.fiscal_treatment is distinct from old.fiscal_treatment or new.fiscal_rate_bps is distinct from old.fiscal_rate_bps
  then raise exception 'loyalty_offer_stock_reserved' using errcode='23514'; end if;
 end if;
 if tg_op='DELETE' then return old; end if; return new;
end $fn$;
create function pronto_private.loyalty_offer_guard_batch()
returns trigger language plpgsql security definer set search_path to '' as $fn$
declare held bigint;
begin
 select coalesce(sum(quantity),0) into held from pronto_private.loyalty_offer_stock_holds
  where batch_id=old.id and status='reserved';
 if held>0 then
  if tg_op='DELETE' then raise exception 'loyalty_offer_lot_reserved' using errcode='23514'; end if;
  if new.qty<held or new.id is distinct from old.id or new.business_id is distinct from old.business_id
   or new.product_id is distinct from old.product_id or new.unit_cost_cents is distinct from old.unit_cost_cents
   or new.expires_on is distinct from old.expires_on or new.lot_number is distinct from old.lot_number
  then raise exception 'loyalty_offer_lot_reserved' using errcode='23514'; end if;
 end if;
 if tg_op='DELETE' then return old; end if; return new;
end $fn$;
create trigger loyalty_offer_protect_product before update or delete on public.pronto_products
 for each row execute function pronto_private.loyalty_offer_guard_product();
create trigger loyalty_offer_protect_batch before update or delete on public.pronto_batches
 for each row execute function pronto_private.loyalty_offer_guard_batch();

create function pronto_private.loyalty_offer_reserve_stock()
returns trigger language plpgsql set search_path to '' as $fn$
declare w pronto_private.loyalty_rewards%rowtype; t pronto_private.restaurant_tabs%rowtype;
 review pronto_private.loyalty_offer_fiscal_reviews%rowtype;
 p public.pronto_products%rowtype; b public.pronto_batches%rowtype;
 product_held bigint; lot_held bigint; allocated bigint; members bigint;
begin
 select * into w from pronto_private.loyalty_rewards where id=new.reward_id;
 if not found or w.kind<>'free_product' then return new; end if;
 select * into t from pronto_private.restaurant_tabs where id=new.tab_id and business_id=new.business_id for update;
 if not found or t.state<>'open' or t.bill_requested_at is not null
  or w.business_id is distinct from t.business_id or w.branch_id is distinct from t.branch_id
  or auth.uid() is null or coalesce(pronto_private.restaurant_role(t.business_id,t.branch_id),'') not in ('owner','manager')
  or pronto_private.restaurant_premium_state(t.business_id,t.branch_id) is distinct from 'active'
  or not exists(select 1 from pronto_private.loyalty_programs q where q.business_id=t.business_id and q.enabled)
  or not exists(select 1 from pronto_private.fiscal_issue_release q where q.business_id=t.business_id and q.enabled)
  or not w.enabled or w.starts_at>now() or w.ends_at is null or w.ends_at<=now()
  or new.status<>'reserved' or new.fulfilled_at is not null or new.sale_id is not null
  or new.points_cost<>w.points_cost or new.expires_at<=now() or new.expires_at>now()+interval '15 minutes'
 then raise exception 'loyalty_offer_reservation_not_authorized' using errcode='42501'; end if;
 select count(distinct v.member_id) into members from pronto_private.loyalty_verified_sessions v
 join pronto_private.restaurant_guest_sessions g on g.id=v.session_id
 where v.business_id=t.business_id and g.business_id=t.business_id and g.branch_id=t.branch_id and g.tab_id=t.id;
 if members<>1 or not exists(select 1 from pronto_private.loyalty_verified_sessions v
  join pronto_private.restaurant_guest_sessions g on g.id=v.session_id
  where v.business_id=t.business_id and v.member_id=new.member_id and g.business_id=t.business_id
   and g.branch_id=t.branch_id and g.tab_id=t.id and g.status='authorized' and g.credential_rotated and g.expires_at>now())
 then raise exception 'loyalty_offer_identity_invalid' using errcode='42501'; end if;
 -- Trigger name sorts after loyalty_lots_on_reservation. Failure rolls back both holds.
 select coalesce(sum(points),0) into allocated from pronto_private.loyalty_lot_allocations
  where redemption_id=new.id and business_id=t.business_id and member_id=new.member_id and status='reserved';
 if allocated<>new.points_cost then raise exception 'loyalty_offer_points_not_reserved'; end if;
 select * into review from pronto_private.loyalty_offer_fiscal_reviews
  where reward_id=w.id and business_id=t.business_id and branch_id=t.branch_id and product_id=w.product_id
  order by version desc limit 1;
 -- No real approval path exists in this phase. Ordinary proposals ALWAYS have approved=false.
 if not found or review.proposal->'approved' is distinct from 'true'::jsonb
  or review.proposal->>'status' is distinct from 'approved_fiscal_review'
 then raise exception 'loyalty_offer_fiscal_review_required' using errcode='42501'; end if;
 if exists(select 1 from pronto_private.loyalty_offer_stock_holds h
  join pronto_private.loyalty_redemptions d on d.id=h.redemption_id
  where h.business_id=t.business_id and d.tab_id=t.id and h.status='reserved')
 then raise exception 'loyalty_offer_multiple' using errcode='22023'; end if;
 -- Lock product then batch in the same order as ordinary inventory writes.
 select * into p from public.pronto_products where id=w.product_id and business_id=t.business_id
  and branch_id=t.branch_id and active for update;
 if not found or p.unit<>'un' or p.allow_fractional
  or p.price_cents is distinct from (review.snapshot->>'catalogue_price_cents')::bigint
  or p.fiscal_treatment is distinct from review.snapshot->>'catalogue_fiscal_treatment'
  or p.fiscal_rate_bps is distinct from (review.snapshot->>'catalogue_fiscal_rate_bps')::integer
  or w.points_cost is distinct from (review.snapshot->>'points_cost')::integer
 then raise exception 'loyalty_offer_review_stale' using errcode='40001'; end if;
 select * into b from public.pronto_batches where id=(review.snapshot->>'batch_id')::uuid
  and business_id=t.business_id and product_id=p.id for update;
 if not found or b.unit_cost_cents is null or b.unit_cost_cents<=0
  or b.unit_cost_cents is distinct from (review.snapshot->>'unit_cost_cents')::bigint
  or b.lot_number is distinct from review.snapshot->>'lot_number'
  or b.expires_on is distinct from (review.snapshot->>'expires_on')::date
  or (b.expires_on is not null and b.expires_on<=(now() at time zone 'Africa/Maputo')::date)
 then raise exception 'loyalty_offer_review_stale' using errcode='40001'; end if;
 select coalesce(sum(quantity),0) into product_held from pronto_private.loyalty_offer_stock_holds
  where product_id=p.id and status='reserved';
 select coalesce(sum(quantity),0) into lot_held from pronto_private.loyalty_offer_stock_holds
  where batch_id=b.id and status='reserved';
 if p.stock-product_held<1 or b.qty-lot_held<1 then
  raise exception 'loyalty_offer_stock_insufficient' using errcode='22023'; end if;
 -- Change row versions under the locks: concurrent RR writers must not reuse stale hold counts.
 update public.pronto_products set revision=revision+1 where id=p.id and business_id=t.business_id;
 update public.pronto_batches set qty=qty where id=b.id and business_id=t.business_id;
 insert into pronto_private.loyalty_offer_stock_holds(redemption_id,business_id,branch_id,reward_id,review_version,product_id,batch_id)
 values(new.id,t.business_id,t.branch_id,w.id,review.version,p.id,b.id);
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(t.business_id,auth.uid(),'restaurant.loyalty_offer_stock_reserved',
 jsonb_build_object('redemption_id',new.id,'reward_id',w.id,'product_id',p.id,'batch_id',b.id,'quantity',1,'review_version',review.version));
 return new;
end $fn$;
create trigger loyalty_offer_stock_on_reservation after insert on pronto_private.loyalty_redemptions
 for each row execute function pronto_private.loyalty_offer_reserve_stock();

-- Cancellation and expiry follow the existing reservation lifecycle.
-- Delivery and consumption must remain blocked until a real fiscal/GL settlement adapter exists.
create function pronto_private.loyalty_offer_reservation_lifecycle()
returns trigger language plpgsql set search_path to '' as $fn$
declare h pronto_private.loyalty_offer_stock_holds%rowtype;
begin
 if not exists(select 1 from pronto_private.loyalty_rewards w where w.id=old.reward_id and w.kind='free_product') then return new; end if;
 if new.business_id is distinct from old.business_id or new.reward_id is distinct from old.reward_id
  or new.member_id is distinct from old.member_id or new.tab_id is distinct from old.tab_id
  or new.request_key is distinct from old.request_key or new.points_cost is distinct from old.points_cost
  or new.expires_at is distinct from old.expires_at
  or new.status not in ('reserved','released') or new.fulfilled_at is not null or new.fulfilled_by is not null
  or new.sale_id is not null or new.completed_at is not null or (old.status='released' and new.status<>'released')
 then raise exception 'loyalty_offer_delivery_fiscal_adapter_required' using errcode='42501'; end if;
 if old.status='reserved' and new.status='released' then
  update pronto_private.loyalty_offer_stock_holds set status='released',released_at=now()
   where redemption_id=old.id and business_id=old.business_id and status='reserved' returning * into h;
  if not found then raise exception 'loyalty_offer_stock_hold_missing'; end if;
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(old.business_id,auth.uid(),'restaurant.loyalty_offer_stock_released',
    jsonb_build_object('redemption_id',old.id,'product_id',h.product_id,'batch_id',h.batch_id,'quantity',h.quantity));
 end if;
 return new;
end $fn$;
create trigger loyalty_offer_reservation_guard before update on pronto_private.loyalty_redemptions
 for each row execute function pronto_private.loyalty_offer_reservation_lifecycle();

create function pronto_private.loyalty_offer_guard_paid_tab()
returns trigger language plpgsql security definer set search_path to '' as $fn$
begin
 if new.state='paid' and old.state is distinct from new.state and exists(
  select 1 from pronto_private.loyalty_offer_stock_holds h join pronto_private.loyalty_redemptions d on d.id=h.redemption_id
  where d.tab_id=new.id and h.business_id=new.business_id and h.status='reserved')
 then raise exception 'loyalty_offer_delivery_fiscal_adapter_required' using errcode='42501'; end if;
 return new;
end $fn$;
create trigger loyalty_offer_no_paid_without_fiscal_adapter before update of state on pronto_private.restaurant_tabs
 for each row execute function pronto_private.loyalty_offer_guard_paid_tab();
revoke all on function pronto_private.loyalty_offer_guard_product(),pronto_private.loyalty_offer_guard_batch(),
 pronto_private.loyalty_offer_reserve_stock(),pronto_private.loyalty_offer_reservation_lifecycle(),
 pronto_private.loyalty_offer_guard_paid_tab() from public,anon,authenticated;
