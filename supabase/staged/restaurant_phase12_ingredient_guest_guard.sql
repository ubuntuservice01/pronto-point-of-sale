-- DISPOSABLE ONLY: guest approval and deferred outgoing-stock protection.
CREATE OR REPLACE FUNCTION public.pronto_restaurant_guest_order_decide(p_business uuid, p_branch uuid, p_order uuid, p_revision integer, p_key uuid, p_accepted integer[], p_reason text, p_confirmed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o pronto_private.restaurant_guest_orders%rowtype; s pronto_private.restaurant_guest_sessions%rowtype;
 t pronto_private.restaurant_tabs%rowtype; d pronto_private.restaurant_menu_drafts%rowtype; p public.pronto_products%rowtype;
 chosen integer[]; reason text:=nullif(btrim(p_reason),''); h bytea; n integer; idx integer; total bigint:=0;
 item jsonb; pub jsonb; old_pub jsonb; entry jsonb; original_entry jsonb; tax jsonb;
 fiscal_snapshot jsonb:='{}'; recipe uuid; line_id uuid;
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
   recipe:=pronto_private.restaurant_active_recipe(p_business,p_branch,p.id);
   -- Paid extras have no ingredient mapping yet: fail closed, not free stock.
   if recipe is not null and coalesce(jsonb_array_length(item->'extras'),0)>0 then
    raise exception 'restaurant_recipe_extras_unsupported' using errcode='22023'; end if;
   if recipe is null and pronto_private.restaurant_order_stock(p_business,p.id,p.stock)<
    (select sum((o.items->x->>'quantity')::numeric) from unnest(chosen) x where o.items->x->>'product_id'=p.id::text)
     +pronto_private.restaurant_ingredient_reserved(p_business,p_branch,p.id) then
    raise exception 'restaurant_order_unavailable' using errcode='22023'; end if;
   total:=total+(item->>'line_total_cents')::bigint;
  end loop;
  foreach idx in array chosen loop
   item:=o.items->idx;
   insert into pronto_private.restaurant_tab_items(id,tab_id,product_id,product_name,quantity,unit,added_by,
    kitchen_status,kitchen_note,counter_status,guest_order_id,guest_line_index,service_sector)
   values(gen_random_uuid(),o.tab_id,(item->>'product_id')::uuid,item->>'name',(item->>'quantity')::numeric,item->>'unit',auth.uid(),
    'queued',nullif(item->>'note',''),'pending',o.id,idx,item->>'sector') returning id into line_id;
   recipe:=pronto_private.restaurant_active_recipe(p_business,p_branch,(item->>'product_id')::uuid);
   if recipe is not null then
    perform pronto_private.restaurant_reserve_ingredients(p_business,p_branch,line_id,recipe);
   else
    -- Recheck after earlier lines in this same approval have reserved ingredients.
    select * into p from public.pronto_products where id=(item->>'product_id')::uuid and business_id=p_business and branch_id=p_branch;
    if pronto_private.restaurant_order_stock(p_business,p.id,p.stock)<pronto_private.restaurant_ingredient_reserved(p_business,p_branch,p.id) then
     raise exception 'restaurant_order_unavailable' using errcode='22023'; end if;
   end if;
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
end $function$;

CREATE OR REPLACE FUNCTION pronto_private.restaurant_reserved_stock_after_movement()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.pronto_products%rowtype; reserved numeric;
begin
 select x.* into p from public.pronto_products x
 join public.pronto_businesses b on b.id=x.business_id
 where x.id=new.product_id and x.business_id=new.business_id and b.business_type='restaurant';
 if not found then return null; end if;
 reserved:=pronto_private.restaurant_ingredient_reserved(p.business_id,p.branch_id,p.id);
 -- Direct POS/credit sales of prepared dishes are not supported until their
 -- own recipe-aware checkout is ready. Do not allow finished-stock deduction.
 if new.kind='sale' and pronto_private.restaurant_active_recipe(p.business_id,p.branch_id,p.id) is not null then
  raise exception 'restaurant_prepared_direct_sale_unsupported' using errcode='22023'; end if;
 if reserved>0 and pronto_private.restaurant_order_stock(p.business_id,p.id,p.stock)<reserved then
  raise exception 'restaurant_stock_reserved' using errcode='22023';
 end if;
 return null;
end $function$;
