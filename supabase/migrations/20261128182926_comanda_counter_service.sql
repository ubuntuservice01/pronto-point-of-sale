-- Comanda accounts use the restaurant service APIs, outside the commercial role.
alter table public.pronto_memberships drop constraint pronto_memberships_role_check;
alter table public.pronto_memberships add constraint pronto_memberships_role_check
 check(role in ('owner','manager','cashier','stock','finance','kitchen','comanda'));

create or replace function pronto_private.member_role(target_business uuid)
returns text language sql stable security definer set search_path='' as $$
 select case when r.role not in ('kitchen','comanda') then r.role end
 from (select pronto_private.active_member_role(target_business) as role) r
$$;

create function public.pronto_comanda_businesses()
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'status',b.status,
  'business_type',b.business_type) order by b.name,b.id),'[]'::jsonb)
 from public.pronto_memberships m join public.pronto_businesses b on b.id=m.business_id
 where m.user_id=(select auth.uid()) and m.role='comanda' and m.active
  and b.status='active' and b.business_type<>'pharmacy'
$$;
revoke all on function public.pronto_comanda_businesses() from public,anon,authenticated;
grant execute on function public.pronto_comanda_businesses() to authenticated;

create function public.pronto_comanda_branches(p_business uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if pronto_private.active_member_role(p_business) is distinct from 'comanda' then
  raise exception 'restaurant_access_denied' using errcode='42501';
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'name',b.name) order by b.name,b.id)
  from public.pronto_branches b where b.business_id=p_business and b.active
  and pronto_private.branch_allowed(p_business,b.id)),'[]'::jsonb);
end $$;
revoke all on function public.pronto_comanda_branches(uuid) from public,anon,authenticated;
grant execute on function public.pronto_comanda_branches(uuid) to authenticated;

alter table pronto_private.restaurant_tabs
 add column bill_requested_at timestamptz,
 add column bill_requested_by uuid references auth.users(id);
alter table pronto_private.restaurant_tab_items
 add column counter_status text check(counter_status in ('pending','delivered','cancel_review','cancelled')),
 add column delivered_by uuid references auth.users(id),
 add column delivered_at timestamptz,
 add column cancelled_by uuid references auth.users(id),
 add column cancel_requested_at timestamptz,
 add column cancel_reason text,
 add column cancel_reviewed_by uuid references auth.users(id),
 add column cancel_reviewed_at timestamptz,
 add column cancel_resolution text check(cancel_resolution in ('returned','loss','reject'));

create or replace function pronto_private.restaurant_role(p_business uuid,p_branch uuid)
returns text language plpgsql stable security definer set search_path='' as $$
declare v_role text:=pronto_private.active_member_role(p_business);
begin
 if coalesce(v_role,'') not in ('owner','manager','cashier','comanda') or
  not pronto_private.branch_allowed(p_business,p_branch) or not exists(
   select 1 from public.pronto_branches b join public.pronto_businesses c on c.id=b.business_id
   where b.id=p_branch and b.business_id=p_business and b.active and c.business_type<>'pharmacy') then
  raise exception 'restaurant_access_denied' using errcode='42501';
 end if;
 return v_role;
end $$;
revoke all on function pronto_private.restaurant_role(uuid,uuid) from public,anon,authenticated;

create or replace function public.pronto_restaurant_snapshot(p_business uuid,p_branch uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_role text:=pronto_private.restaurant_role(p_business,p_branch);
begin
 return jsonb_build_object(
  'products',case when v_role='comanda' then coalesce((select jsonb_agg(to_jsonb(p) order by p.name,p.id)
   from (select id,name,code,unit from public.pronto_products where business_id=p_business
    and branch_id=p_branch and active order by name,id limit 500) p),'[]'::jsonb) else '[]'::jsonb end,
  'tables',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,
   'occupied',exists(select 1 from pronto_private.restaurant_tabs t where t.table_id=m.id and t.state='open'))
   order by m.name,m.id) from pronto_private.restaurant_tables m
   where m.business_id=p_business and m.branch_id=p_branch),'[]'::jsonb),
  'tabs',coalesce((select jsonb_agg(jsonb_build_object(
   'id',t.id,'label',coalesce(m.name,t.customer_label),'customer_label',t.customer_label,
   'state',t.state,'opened_at',t.opened_at,'closed_at',t.closed_at,'bill_requested_at',t.bill_requested_at,
   'sale_id',case when v_role<>'comanda' then t.sale_id end,
   'total_cents',case when v_role='comanda' then null when t.state='paid' then a.total_cents when t.state='open' then items.total end,
   'items',items.list) order by t.opened_at,t.id)
   from (select * from pronto_private.restaurant_tabs z where z.business_id=p_business and z.branch_id=p_branch
    and z.state='open'
    union all
    select * from (select * from pronto_private.restaurant_tabs z where z.business_id=p_business and z.branch_id=p_branch
     and z.state in ('paid','cancelled') order by z.closed_at desc,z.id desc limit 20) recent) t
   left join pronto_private.restaurant_tables m on m.id=t.table_id
   left join public.pronto_sales a on a.business_id=t.business_id and a.id=t.sale_id
   cross join lateral (
    select coalesce((select sum(round(g.qty*p.price_cents))
     from (select product_id,sum(quantity) qty from pronto_private.restaurant_tab_items where tab_id=t.id and counter_status is distinct from 'cancelled' group by product_id) g
     join public.pronto_products p on p.id=g.product_id and p.business_id=p_business and p.branch_id=p_branch),0) as total,
     coalesce((select jsonb_agg(jsonb_build_object(
      'id',i.id,'product_name',i.product_name,'quantity',i.quantity,'unit',i.unit,
      'counter_status',i.counter_status,'delivered_at',i.delivered_at,'delivered_by',dp.display_name,
      'cancel_requested_at',i.cancel_requested_at,'cancelled_by',cp.display_name,'cancel_reason',i.cancel_reason,
      'cancel_reviewed_at',i.cancel_reviewed_at,'cancel_reviewed_by',rp.display_name,'cancel_resolution',i.cancel_resolution,
      'kitchen_status',i.kitchen_status,'kitchen_note',i.kitchen_note,'added_at',i.added_at)
      order by i.added_at,i.id) from pronto_private.restaurant_tab_items i
      left join public.pronto_profiles dp on dp.user_id=i.delivered_by
      left join public.pronto_profiles cp on cp.user_id=i.cancelled_by
      left join public.pronto_profiles rp on rp.user_id=i.cancel_reviewed_by where i.tab_id=t.id),'[]'::jsonb) as list
   ) items),'[]'::jsonb));
end $$;
revoke all on function public.pronto_restaurant_snapshot(uuid,uuid) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_snapshot(uuid,uuid) to authenticated;

create or replace function public.pronto_restaurant_action(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_actor uuid:=(select auth.uid()); v_business uuid; v_branch uuid; v_role text;
 v_id uuid; v_tab_id uuid; v_table uuid; v_product uuid; v_name text; v_note text;
 v_qty numeric; v_kitchen boolean; v_status text; v_next text; v_payment text; v_cash bigint;
 v_total bigint; v_items jsonb; v_sale jsonb; v_payment_data jsonb; v_result jsonb;
 v_tab pronto_private.restaurant_tabs%rowtype; v_line pronto_private.restaurant_tab_items%rowtype;
 v_p public.pronto_products%rowtype;
begin
 if jsonb_typeof(p_data) is distinct from 'object' or pg_column_size(p_data)>4096 then
  raise exception 'restaurant_invalid' using errcode='22023';
 end if;
 v_business:=(p_data->>'business_id')::uuid;
 v_branch:=(p_data->>'branch_id')::uuid;
 v_role:=pronto_private.restaurant_role(v_business,v_branch);
 if v_role='comanda' and coalesce(p_action,'') not in
  ('tab_open','item_add','bill_request','bill_resume','counter_cancel','tab_cancel') then
  raise exception 'restaurant_access_denied' using errcode='42501';
 end if;
 v_id:=(p_data->>'operation_id')::uuid;
 v_tab_id:=(p_data->>'tab_id')::uuid;
 if p_action in ('table_create','tab_open','item_add','tab_pay') and v_id is null then
  raise exception 'restaurant_invalid' using errcode='22023';
 end if;

 if p_action='table_create' then
  if v_role not in ('owner','manager') then raise exception 'restaurant_access_denied' using errcode='42501'; end if;
  v_name:=nullif(btrim(p_data->>'name'),'');
  if v_name is null or length(v_name)>60 then raise exception 'restaurant_name_required' using errcode='22023'; end if;
  insert into pronto_private.restaurant_tables(id,business_id,branch_id,name)
  values(v_id,v_business,v_branch,v_name) on conflict(id) do nothing;
  if not exists(select 1 from pronto_private.restaurant_tables m where m.id=v_id and m.name=v_name
   and m.business_id=v_business and m.branch_id=v_branch) then raise exception 'restaurant_conflict' using errcode='22023'; end if;
  return jsonb_build_object('id',v_id);
 end if;

 if p_action='tab_open' then
  v_table:=nullif(p_data->>'table_id','')::uuid;
  v_name:=nullif(btrim(p_data->>'customer_label'),'');
  if (v_table is null and v_name is null) or length(v_name)>60 or (v_table is not null and not exists(
   select 1 from pronto_private.restaurant_tables m where m.id=v_table and m.business_id=v_business and m.branch_id=v_branch)) then
   raise exception 'restaurant_name_required' using errcode='22023';
  end if;
  insert into pronto_private.restaurant_tabs(id,business_id,branch_id,table_id,customer_label,opened_by)
  values(v_id,v_business,v_branch,v_table,v_name,v_actor) on conflict(id) do nothing;
  if not exists(select 1 from pronto_private.restaurant_tabs t where t.id=v_id and t.opened_by=v_actor
   and t.business_id=v_business and t.branch_id=v_branch and t.table_id is not distinct from v_table
   and t.customer_label is not distinct from v_name) then raise exception 'restaurant_conflict' using errcode='22023'; end if;
  return jsonb_build_object('id',v_id);
 end if;

 select * into v_tab from pronto_private.restaurant_tabs t where t.id=v_tab_id
  and t.business_id=v_business and t.branch_id=v_branch for update;
 if not found then raise exception 'restaurant_access_denied' using errcode='42501'; end if;

 if p_action='tab_pay' then
  v_payment:=p_data->>'method';
  v_cash:=(p_data->>'cash_received_cents')::bigint;
  v_payment_data:=jsonb_build_object('method',v_payment,'cash',v_cash,'quote',p_data->'expected_total_cents',
   'actor',v_actor,'session',p_data->'session_id','reference',p_data->'reference','confirmed',p_data->'confirmed');
  if v_tab.state='paid' and v_tab.payment_key=v_id and v_tab.payment_request=v_payment_data then
   select jsonb_build_object('sale_id',a.id,'total_cents',a.total_cents,
    'change_cents',case when v_payment='cash' then v_cash-a.total_cents else 0 end,'duplicate',true)
   into v_result from public.pronto_sales a where a.id=v_tab.sale_id and a.business_id=v_business;
   return v_result;
  end if;
 end if;
 if v_tab.state<>'open' then raise exception 'restaurant_tab_closed' using errcode='22023'; end if;

 case p_action
 when 'item_add' then
  v_product:=(p_data->>'product_id')::uuid;
  v_note:=nullif(btrim(p_data->>'kitchen_note'),'');
  v_kitchen:=coalesce((p_data->>'send_to_kitchen')::boolean,false);
  v_status:=case when v_kitchen then 'queued' end;
  if coalesce(p_data->>'quantity','') !~ '^[0-9]{1,7}(\.[0-9]{1,3})?$'
   or length(v_note)>180 then raise exception 'restaurant_invalid_item' using errcode='22023'; end if;
  v_qty:=(p_data->>'quantity')::numeric;
  select * into v_line from pronto_private.restaurant_tab_items where id=v_id;
  if found then
   if v_line.tab_id<>v_tab_id or v_line.added_by<>v_actor or v_line.product_id is distinct from v_product
    or v_line.quantity<>v_qty or v_line.kitchen_note is distinct from v_note
    or (v_line.kitchen_status is not null)<>v_kitchen then
    raise exception 'restaurant_conflict' using errcode='22023';
   end if;
   return jsonb_build_object('id',v_id);
  end if;
  if v_tab.bill_requested_at is not null then raise exception 'restaurant_bill_pending' using errcode='22023'; end if;
  select * into v_p from public.pronto_products p where p.id=v_product and p.business_id=v_business
   and p.branch_id=v_branch and p.active;
  if not found or v_qty<=0 or v_qty>1000000 or
   (not v_p.allow_fractional and v_qty<>trunc(v_qty)) or
   (select count(*) from pronto_private.restaurant_tab_items where tab_id=v_tab_id)>=100 then
   raise exception 'restaurant_invalid_item' using errcode='22023';
  end if;
  insert into pronto_private.restaurant_tab_items(id,tab_id,product_id,product_name,quantity,unit,added_by,kitchen_status,kitchen_note,counter_status)
  values(v_id,v_tab_id,v_product,v_p.name,v_qty,v_p.unit,v_actor,v_status,v_note,case when not v_kitchen then 'pending' end);
  return jsonb_build_object('id',v_id);
 when 'bill_request', 'bill_resume' then
  if p_action='bill_request' then
   if not exists(select 1 from pronto_private.restaurant_tab_items
    where tab_id=v_tab_id and counter_status is distinct from 'cancelled') then
    raise exception 'restaurant_empty' using errcode='22023';
   end if;
   update pronto_private.restaurant_tabs set bill_requested_at=now(),bill_requested_by=v_actor
    where id=v_tab_id and bill_requested_at is null;
  else
   update pronto_private.restaurant_tabs set bill_requested_at=null,bill_requested_by=null
    where id=v_tab_id and bill_requested_at is not null;
  end if;
  if found then
   insert into public.pronto_audit_events(business_id,actor_id,event,payload)
    values(v_business,v_actor,'restaurant.'||p_action,jsonb_build_object('tab_id',v_tab_id,'branch_id',v_branch));
  end if;
  return jsonb_build_object('id',v_tab_id);
 when 'counter_deliver','counter_cancel','counter_review' then
  if (p_action='counter_deliver' and v_role='comanda') or
   (p_action='counter_review' and v_role not in ('owner','manager')) then
   raise exception 'restaurant_access_denied' using errcode='42501';
  end if;
  select * into v_line from pronto_private.restaurant_tab_items
   where id=(p_data->>'item_id')::uuid and tab_id=v_tab_id for update;
  if not found or v_line.counter_status is null then raise exception 'restaurant_counter_invalid' using errcode='22023'; end if;
  if p_action='counter_deliver' then
   if v_line.counter_status='delivered' and v_line.delivered_by=v_actor then
    return jsonb_build_object('id',v_line.id);
   end if;
   if v_line.counter_status<>'pending' then raise exception 'restaurant_counter_invalid' using errcode='22023'; end if;
   update pronto_private.restaurant_tab_items set counter_status='delivered',delivered_at=now(),delivered_by=v_actor
    where id=v_line.id;
  elsif p_action='counter_cancel' then
   v_note:=btrim(p_data->>'reason');
   if v_note is null or length(v_note) not between 3 and 180 then
    raise exception 'restaurant_counter_reason_required' using errcode='22023';
   end if;
   if v_line.counter_status in ('cancelled','cancel_review') and v_line.cancelled_by=v_actor
    and v_line.cancel_reason=v_note then return jsonb_build_object('id',v_line.id); end if;
   if v_line.counter_status not in ('pending','delivered') then
    raise exception 'restaurant_counter_invalid' using errcode='22023';
   end if;
   update pronto_private.restaurant_tab_items set
    counter_status=case when v_line.counter_status='pending' then 'cancelled' else 'cancel_review' end,
    cancel_requested_at=now(),cancelled_by=v_actor,cancel_reason=v_note,
    cancel_reviewed_at=null,cancel_reviewed_by=null,cancel_resolution=null
    where id=v_line.id;
  else
   v_next:=p_data->>'resolution';
   if coalesce(v_next,'') not in ('returned','loss','reject') then
    raise exception 'restaurant_counter_invalid' using errcode='22023';
   end if;
   if v_line.cancel_reviewed_by=v_actor and v_line.cancel_resolution=v_next then
    return jsonb_build_object('id',v_line.id);
   end if;
   if v_line.counter_status<>'cancel_review' then raise exception 'restaurant_counter_invalid' using errcode='22023'; end if;
   if v_next='loss' then
    select * into v_p from public.pronto_products where id=v_line.product_id
     and business_id=v_business and branch_id=v_branch and unit=v_line.unit for update;
    if not found then raise exception 'product_unavailable' using errcode='22023'; end if;
    perform pronto_private.inventory_action('inventory_adjust',jsonb_build_object(
     'business_id',v_business,'branch_id',v_branch,'product_id',v_line.product_id,
     'expected_revision',v_p.revision,'delta',-v_line.quantity,
     'reason','Perda de comanda '||v_tab_id::text||' · artigo '||v_line.id::text));
   end if;
   update pronto_private.restaurant_tab_items set counter_status=case when v_next='reject' then 'delivered' else 'cancelled' end,
    cancel_reviewed_at=now(),cancel_reviewed_by=v_actor,cancel_resolution=v_next where id=v_line.id;
  end if;
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(v_business,v_actor,'restaurant.'||p_action,jsonb_build_object('tab_id',v_tab_id,'branch_id',v_branch,
    'item_id',v_line.id,'reason',v_note,'resolution',v_next));
  return jsonb_build_object('id',v_line.id);
 when 'kitchen_update' then
  v_next:=p_data->>'status';
  select * into v_line from pronto_private.restaurant_tab_items
   where id=(p_data->>'item_id')::uuid and tab_id=v_tab_id for update;
  if not found or v_line.kitchen_status is null or coalesce(v_next,'') not in ('preparing','ready') then
   raise exception 'restaurant_invalid_kitchen_status' using errcode='22023';
  end if;
  if v_next<>v_line.kitchen_status then
   if (v_line.kitchen_status,v_next) not in (('queued','preparing'),('preparing','ready')) then
    raise exception 'restaurant_invalid_kitchen_status' using errcode='22023';
   end if;
   update pronto_private.restaurant_tab_items set kitchen_status=v_next,kitchen_updated_by=v_actor,kitchen_updated_at=now()
    where id=v_line.id;
  end if;
  return jsonb_build_object('id',v_line.id);
 when 'tab_cancel' then
  if exists(select 1 from pronto_private.restaurant_tab_items where tab_id=v_tab_id and counter_status is distinct from 'cancelled') then
   raise exception 'restaurant_not_empty' using errcode='22023';
  end if;
  update pronto_private.restaurant_tabs set state='cancelled',closed_at=now() where id=v_tab_id;
  return jsonb_build_object('id',v_tab_id);
 when 'tab_pay' then
  if coalesce(v_payment,'') not in ('cash','mpesa','emola','transfer') or
   (v_payment='cash' and v_cash is null) or length(p_data->>'reference')>128 or
   (v_payment<>'cash' and p_data->'confirmed' is distinct from 'true'::jsonb) then
   raise exception 'restaurant_payment_required' using errcode='22023';
  end if;
  if exists(select 1 from pronto_private.restaurant_tab_items
   where tab_id=v_tab_id and kitchen_status in ('queued','preparing')) then
   raise exception 'restaurant_kitchen_pending' using errcode='22023';
  end if;
  if exists(select 1 from pronto_private.restaurant_tab_items where tab_id=v_tab_id
   and counter_status in ('pending','cancel_review')) then
   raise exception 'restaurant_counter_pending' using errcode='22023';
  end if;
  -- Preserve the regular checkout lock order before reading the final price.
  perform pg_advisory_xact_lock(hashtextextended(v_business::text||':'||v_id::text,0));
  if nullif(p_data->>'session_id','') is not null then
   perform 1 from public.pronto_cash_sessions s where s.id=(p_data->>'session_id')::uuid
    and s.business_id=v_business and s.branch_id=v_branch and s.operator_id=v_actor
    and s.status='open' and s.blocked_at is null and s.close_requested_at is null for update;
   if not found then raise exception 'cash_session_unavailable' using errcode='22023'; end if;
  end if;
  perform 1 from public.pronto_products p where p.business_id=v_business and p.branch_id=v_branch
   and p.id in (select product_id from pronto_private.restaurant_tab_items where tab_id=v_tab_id and counter_status is distinct from 'cancelled')
   order by p.id for update;
  select jsonb_agg(jsonb_build_object('product_id',g.product_id,'quantity',g.qty) order by g.product_id),
   sum(round(g.qty*p.price_cents))::bigint into v_items,v_total
  from (select product_id,sum(quantity) qty from pronto_private.restaurant_tab_items where tab_id=v_tab_id and counter_status is distinct from 'cancelled' group by product_id) g
  left join public.pronto_products p on p.id=g.product_id and p.business_id=v_business and p.branch_id=v_branch;
  if v_total is null or v_total is distinct from (p_data->>'expected_total_cents')::bigint then
   raise exception 'restaurant_total_changed' using errcode='22023';
  end if;
  v_sale:=public.pronto_merchant_action('sale_complete',jsonb_build_object(
   'business_id',v_business,'branch_id',v_branch,'session_id',p_data->'session_id',
   'idempotency_key',v_id,'discount_cents',0,'items',v_items,
   'cash_received_cents',case when v_payment='cash' then v_cash else 0 end,
   'allocations',jsonb_build_array(jsonb_build_object('method',v_payment,'amount_cents',v_total,
    'reference',coalesce(p_data->>'reference','')))));
  if (v_sale->>'duplicate')::boolean is true then
   raise exception 'restaurant_conflict' using errcode='22023';
  end if;
  update pronto_private.restaurant_tabs set state='paid',closed_at=now(),sale_id=(v_sale->>'sale_id')::uuid,
   payment_key=v_id,payment_request=v_payment_data where id=v_tab_id;
  return v_sale;
 else
  raise exception 'restaurant_invalid' using errcode='22023';
 end case;
end $$;
revoke all on function public.pronto_restaurant_action(text,jsonb) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_action(text,jsonb) to authenticated;

create or replace function pronto_private.owner_assign_staff(
 p_business uuid,p_user uuid,p_display_name text,p_role text
) returns jsonb language plpgsql volatile security definer set search_path=''
as $$
declare
 v_actor uuid:=(select auth.uid());
 v_name text:=pg_catalog.btrim(p_display_name);
begin
 if v_actor is null or p_business is null or p_user is null or
  coalesce(pronto_private.member_role(p_business),'')<>'owner' then
  raise exception 'owner_required' using errcode='42501';
 end if;
 if p_role not in ('manager','cashier','stock','finance','kitchen','comanda') or
  v_name is null or length(v_name) not between 2 and 120 or p_user=v_actor then
  raise exception 'invalid_team_member' using errcode='22023';
 end if;
 if not exists(select 1 from auth.users where id=p_user and is_anonymous=false) then
  raise exception 'unknown_auth_user' using errcode='22023';
 end if;
 if exists(select 1 from pronto_private.ubuntu_super_admins where user_id=p_user and active) then
  raise exception 'global_admin_cannot_join_shop' using errcode='22023';
 end if;
 -- Serialise membership changes for this business with commercial onboarding.
 perform 1 from public.pronto_businesses where id=p_business and status='active' for update;
 if not found then raise exception 'shop_inactive' using errcode='42501'; end if;
 if exists(select 1 from public.pronto_memberships
   where business_id=p_business and user_id=p_user and role='owner' and active) then
  raise exception 'cannot_modify_owner' using errcode='42501';
 end if;
 if p_role in ('kitchen','comanda') and exists(select 1 from public.pronto_businesses
  where id=p_business and business_type='pharmacy') then
  raise exception 'kitchen_access_denied' using errcode='42501';
 end if;
 if p_role in ('kitchen','comanda') and exists(select 1 from public.pronto_cash_sessions
  where business_id=p_business and operator_id=p_user and status='open') then
  raise exception 'kitchen_close_cash_first' using errcode='22023';
 end if;
 insert into public.pronto_profiles(user_id,display_name)
  values(p_user,v_name)
  on conflict(user_id) do update set display_name=excluded.display_name,updated_at=now();
 insert into public.pronto_memberships(business_id,user_id,role,active)
  values(p_business,p_user,p_role,true)
  on conflict(business_id,user_id) do update set role=excluded.role,active=true;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
  values(p_business,v_actor,'team.staff_assigned',
   pg_catalog.jsonb_build_object('user_id',p_user,'role',p_role));
 return pg_catalog.jsonb_build_object('business_id',p_business,'user_id',p_user,'role',p_role);
end;
$$;

create or replace function pronto_private.owner_staff_action(p_action text,p_data jsonb)
returns jsonb language plpgsql volatile security definer set search_path=''
as $$
declare
 v_actor uuid:=(select auth.uid());
 v_business uuid;
 v_target uuid;
 v_old record;
 v_new_role text;
 v_new_active boolean;
 v_changed boolean;
 v_result jsonb;
begin
 if v_actor is null or p_data is null or pg_catalog.jsonb_typeof(p_data)<>'object'
  or pg_catalog.pg_column_size(p_data)>4096 then raise exception 'invalid_request' using errcode='22023';end if;
 v_business:=nullif(p_data->>'business_id','')::uuid;
 v_target:=nullif(p_data->>'user_id','')::uuid;
 if v_business is null or v_target is null or v_target=v_actor or
  coalesce(pronto_private.member_role(v_business),'')<>'owner' then
  raise exception 'owner_required' using errcode='42501';end if;
 if p_action not in('role_change','suspend','reactivate') then
  raise exception 'invalid_staff_action' using errcode='22023';end if;
 select role,active into v_old from public.pronto_memberships
  where business_id=v_business and user_id=v_target for update;
 if not found then raise exception 'staff_not_found' using errcode='22023';end if;
 if v_old.role='owner' then raise exception 'cannot_modify_owner' using errcode='42501';end if;
 if exists(select 1 from pronto_private.ubuntu_super_admins
  where user_id=v_target and active) then
  raise exception 'cannot_modify_global_admin' using errcode='42501';end if;
 v_new_role:=v_old.role;
 v_new_active:=v_old.active;
 if p_action='role_change' then
  v_new_role:=p_data->>'role';
  if v_new_role not in('manager','cashier','stock','finance','kitchen','comanda') or v_new_role is null then
   raise exception 'invalid_staff_role' using errcode='22023';end if;
  if v_new_role in ('kitchen','comanda') and exists(select 1 from public.pronto_businesses
   where id=v_business and business_type='pharmacy') then
   raise exception 'kitchen_access_denied' using errcode='42501';
  end if;
  if v_new_role in ('kitchen','comanda') and v_old.role not in ('kitchen','comanda') and exists(select 1 from public.pronto_cash_sessions
    where business_id=v_business and operator_id=v_target and status='open') then
   raise exception 'kitchen_close_cash_first' using errcode='22023';
  end if;
 elsif p_action='suspend' then
  v_new_active:=false;
 else
  v_new_active:=true;
 end if;
 v_changed:=(v_new_role is distinct from v_old.role or v_new_active is distinct from v_old.active);
 if v_changed then
  update public.pronto_memberships set role=v_new_role,active=v_new_active
   where business_id=v_business and user_id=v_target;
 end if;
 v_result:=pg_catalog.jsonb_build_object('user_id',v_target,'role',v_new_role,
  'active',v_new_active,'changed',v_changed);
 if v_changed then
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(v_business,v_actor,'team.'||p_action,
    v_result||pg_catalog.jsonb_build_object('old_role',v_old.role,'old_active',v_old.active));
 end if;
 return v_result;
end $$;

create or replace function pronto_private.owner_set_staff_branches(p_business uuid,p_user uuid,p_branches uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_before uuid[]; v_branches uuid[]; v_role text;
begin
 if coalesce(pronto_private.member_role(p_business),'')<>'owner' then
  raise exception 'owner_required' using errcode='42501';
 end if;
 select m.allowed_branch_ids,m.role into v_before,v_role from public.pronto_memberships m
 where m.business_id=p_business and m.user_id=p_user and m.role<>'owner' for update;
 if not found then raise exception 'staff_not_found' using errcode='22023'; end if;
 if p_branches is not null then
  if cardinality(p_branches)<1 or cardinality(p_branches)> (case when v_role in ('kitchen','comanda') then 500 else 40 end) or
   exists(select 1 from unnest(p_branches) as x(id) where not exists(
    select 1 from public.pronto_branches b where b.id=x.id and b.business_id=p_business and b.active
   )) then raise exception 'invalid_staff_branches' using errcode='22023'; end if;
  select array_agg(distinct x.id order by x.id) into v_branches from unnest(p_branches) as x(id);
  if exists(select 1 from public.pronto_cash_sessions s where s.business_id=p_business
   and s.operator_id=p_user and s.status='open' and not (s.branch_id=any(v_branches))) then
   raise exception 'staff_branch_cash_open' using errcode='22023';
  end if;
 end if;
 if v_before is distinct from v_branches then
  update public.pronto_memberships set allowed_branch_ids=v_branches
   where business_id=p_business and user_id=p_user;
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
  values(p_business,(select auth.uid()),'team.staff_branches_changed',
   jsonb_build_object('user_id',p_user,'previous_branch_ids',v_before,'branch_ids',v_branches));
 end if;
 return jsonb_build_object('user_id',p_user,'branch_ids',v_branches);
end $$;
