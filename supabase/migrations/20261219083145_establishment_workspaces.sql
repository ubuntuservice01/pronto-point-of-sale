-- Preserve all existing classifications, sessions and financial data.
-- Do not silently remove access to an open order during a rolling upgrade.
do $$
begin
 if exists (
  select 1 from pronto_private.restaurant_tabs t
  join public.pronto_businesses b on b.id=t.business_id
  left join public.pronto_business_module_preferences m on m.business_id=b.id
  where t.state='open' and (b.business_type<>'restaurant' or not ('restaurant'=any(m.enabled_modules)))
 ) then raise exception 'resolve_open_tabs_before_sector_change'; end if;
end $$;

alter table public.pronto_branches add column restaurant_service text not null default 'tables'
 check (restaurant_service in ('tables','counter'));

CREATE OR REPLACE FUNCTION pronto_private.normalize_business_type(p_value text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select case lower(pg_catalog.btrim(coalesce(p_value,'')))
  when 'mercearia' then 'grocery'
  when 'grocery' then 'grocery'
  when 'farmácia' then 'pharmacy'
  when 'farmacia' then 'pharmacy'
  when 'pharmacy' then 'pharmacy'
  when 'ferragem' then 'hardware'
  when 'hardware' then 'hardware'
  when 'roupa e calçado' then 'fashion'
  when 'roupa e calcado' then 'fashion'
  when 'fashion' then 'fashion'
  when 'cosméticos' then 'cosmetics'
  when 'cosmeticos' then 'cosmetics'
  when 'cosmetics' then 'cosmetics'
  when 'restaurante' then 'restaurant'
  when 'restaurant' then 'restaurant'
  when 'bar' then 'restaurant'
  when 'restaurante e bar' then 'restaurant'
  when 'restaurante / bar' then 'restaurant'
  when 'loja' then 'general'
  when 'loja / comércio geral' then 'general'
  when 'general' then 'general'
  when 'outro comércio' then 'other'
  when 'outro negócio' then 'other'
  when 'other' then 'other'
  else 'other'
 end;
$function$
;
revoke all on function pronto_private.normalize_business_type(text) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION pronto_private.sync_trial_business_type()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 update public.pronto_businesses
 set business_type=pronto_private.normalize_business_type(new.industry)
 where id=new.business_id;
 if lower(btrim(new.industry))='bar' then
  update public.pronto_branches set restaurant_service='counter' where business_id=new.business_id;
 end if;
 return new;
end;
$function$
;
revoke all on function pronto_private.sync_trial_business_type() from public,anon,authenticated;

CREATE OR REPLACE FUNCTION pronto_private.admin_create_typed_business(p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_actor uuid:=(select auth.uid());
 v_type text;
 v_result jsonb;
 v_business uuid;
begin
 if v_actor is null or not pronto_private.is_ubuntu_super_admin() then
  raise exception 'admin_required' using errcode='42501';
 end if;
 if p_data is null or pg_catalog.jsonb_typeof(p_data)<>'object' or pg_catalog.pg_column_size(p_data)>8192 then
  raise exception 'invalid_payload' using errcode='22023';
 end if;
 v_type:=coalesce(nullif(pg_catalog.btrim(p_data->>'business_type'),''),'general');
 if v_type='bar' then v_type:='restaurant'; end if;
 if v_type not in ('grocery','pharmacy','hardware','fashion','cosmetics','restaurant','general','other') then
  raise exception 'invalid_business_type' using errcode='22023';
 end if;
 v_result:=pronto_private.admin_mutation('business_create',p_data - 'business_type');
 v_business:=(v_result->>'id')::uuid;
 update public.pronto_businesses set business_type=v_type
 where id=v_business and status='suspended';
 if not found then raise exception 'invalid_business' using errcode='22023'; end if;
 if p_data->>'business_type'='bar' then
  update public.pronto_branches set restaurant_service='counter' where business_id=v_business;
 end if;
 insert into pronto_private.admin_actions(actor_id,action,business_id,payload)
 values(v_actor,'business_type_set',v_business,
  pg_catalog.jsonb_build_object('business_type',v_type));
 return v_result || pg_catalog.jsonb_build_object('business_type',v_type);
end;
$function$
;
revoke all on function pronto_private.admin_create_typed_business(jsonb) from public,anon,authenticated;
grant execute on function pronto_private.admin_create_typed_business(jsonb) to authenticated;

-- A preset only narrows the business type. This helper is internal only.
create or replace function pronto_private.restaurant_enabled(p_business uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists (
  select 1 from public.pronto_businesses b
  left join public.pronto_business_module_preferences m on m.business_id=b.id
  where b.id=p_business and b.business_type='restaurant'
    and (m.business_id is null or 'restaurant'=any(m.enabled_modules))
 )
$$;
revoke all on function pronto_private.restaurant_enabled(uuid) from public,anon,authenticated;

create or replace function pronto_private.restaurant_role(p_business uuid,p_branch uuid)
returns text language plpgsql stable security definer set search_path='' as $$
declare v_role text:=pronto_private.active_member_role(p_business);
begin
 if coalesce(v_role,'') not in ('owner','manager','cashier','comanda') or
  not pronto_private.restaurant_enabled(p_business) or not pronto_private.branch_allowed(p_business,p_branch)
  or not exists(select 1 from public.pronto_branches b
   where b.id=p_branch and b.business_id=p_business and b.active) then
  raise exception 'restaurant_access_denied' using errcode='42501';
 end if;
 return v_role;
end $$;
revoke all on function pronto_private.restaurant_role(uuid,uuid) from public,anon,authenticated;

create or replace function pronto_private.require_kitchen(p_business uuid)
returns void language plpgsql stable security definer set search_path='' as $$
begin
 if pronto_private.active_member_role(p_business) is distinct from 'kitchen' or
   not pronto_private.restaurant_enabled(p_business) then
  raise exception 'kitchen_access_denied' using errcode='42501';
 end if;
end $$;
revoke all on function pronto_private.require_kitchen(uuid) from public,anon,authenticated;

create or replace function public.pronto_comanda_branches(p_business uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if pronto_private.active_member_role(p_business) is distinct from 'comanda'
  or not pronto_private.restaurant_enabled(p_business) then
  raise exception 'restaurant_access_denied' using errcode='42501';
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'name',b.name) order by b.name,b.id)
  from public.pronto_branches b where b.business_id=p_business and b.active
  and pronto_private.branch_allowed(p_business,b.id)),'[]'::jsonb);
end $$;

create or replace function public.pronto_comanda_businesses()
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'status',b.status,
  'business_type',b.business_type) order by b.name,b.id),'[]'::jsonb)
 from public.pronto_memberships m join public.pronto_businesses b on b.id=m.business_id
 where m.user_id=(select auth.uid()) and m.role='comanda' and m.active
  and b.status='active' and pronto_private.restaurant_enabled(b.id)
$$;

create or replace function public.pronto_kitchen_businesses()
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'status',b.status,
  'business_type',b.business_type) order by b.name,b.id),'[]'::jsonb)
 from public.pronto_memberships m join public.pronto_businesses b on b.id=m.business_id
 where m.user_id=(select auth.uid()) and m.role='kitchen' and m.active
  and b.status='active' and pronto_private.restaurant_enabled(b.id)
$$;

-- Enforce the boundary for assignments made through any staff RPC, including reactivation.
create or replace function pronto_private.guard_sector_membership()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.active and new.role in ('kitchen','comanda') and not pronto_private.restaurant_enabled(new.business_id) then
  raise exception 'kitchen_access_denied' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function pronto_private.guard_sector_membership() from public,anon,authenticated;
create trigger guard_sector_membership before insert or update of business_id,role,active
 on public.pronto_memberships for each row execute function pronto_private.guard_sector_membership();

create or replace function pronto_private.guard_sector_modules()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if 'restaurant'=any(new.enabled_modules) and not exists (
  select 1 from public.pronto_businesses b where b.id=new.business_id and b.business_type='restaurant'
 ) then raise exception 'restaurant_access_denied' using errcode='42501'; end if;
 if not ('restaurant'=any(new.enabled_modules)) and exists(
  select 1 from pronto_private.restaurant_tabs t where t.business_id=new.business_id and t.state='open'
 ) then raise exception 'restaurant_open_tabs' using errcode='22023'; end if;
 return new;
end $$;
revoke all on function pronto_private.guard_sector_modules() from public,anon,authenticated;
create trigger guard_sector_modules before insert or update on public.pronto_business_module_preferences
 for each row execute function pronto_private.guard_sector_modules();

create or replace function pronto_private.set_restaurant_service(p_business uuid,p_branch uuid,p_service text)
returns text language plpgsql security definer set search_path='' as $$
begin
 if pronto_private.restaurant_role(p_business,p_branch) is distinct from 'owner' then
  raise exception 'restaurant_access_denied' using errcode='42501';
 end if;
 if p_service is null or p_service not in ('tables','counter') then
  raise exception 'restaurant_invalid' using errcode='22023';
 end if;
 update public.pronto_branches set restaurant_service=p_service
 where id=p_branch and business_id=p_business and active;
 if not found then raise exception 'restaurant_access_denied' using errcode='42501';end if;
 return p_service;
end $$;
create or replace function public.pronto_set_restaurant_service(p_business uuid,p_branch uuid,p_service text)
returns text language sql security invoker set search_path='' as $$
 select pronto_private.set_restaurant_service(p_business,p_branch,p_service)
$$;
revoke all on function pronto_private.set_restaurant_service(uuid,uuid,text),public.pronto_set_restaurant_service(uuid,uuid,text) from public,anon;
grant execute on function pronto_private.set_restaurant_service(uuid,uuid,text),public.pronto_set_restaurant_service(uuid,uuid,text) to authenticated;

-- The cashier needs availability and the first eligible lot only. Sale guards
-- still revalidate current quantities, holds, prescription and expiry at commit.
create or replace function pronto_private.pharmacy_sale_lots(p_business uuid,p_branch uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform pronto_private.require_branch(p_business,p_branch);
 if coalesce(pronto_private.member_role(p_business),'') not in ('owner','manager','cashier')
  or not exists(select 1 from public.pronto_businesses where id=p_business and business_type='pharmacy')
  or not exists(select 1 from public.pronto_branches where id=p_branch and business_id=p_business and active) then
  raise exception 'pharmacy_scope' using errcode='42501';
 end if;
 return (select coalesce(jsonb_agg(to_jsonb(lots)),'[]'::jsonb) from (
  select distinct on (b.product_id) b.product_id,b.lot_number,b.expires_on,b.qty,
    sum(b.qty) over (partition by b.product_id) as available
  from public.pronto_batches b
  join public.pronto_products p on p.id=b.product_id and p.business_id=b.business_id
  join public.pronto_medicine_details m on m.product_id=p.id and m.business_id=p.business_id
  where b.business_id=p_business and p.branch_id=p_branch and p.active and b.qty>0
    and btrim(b.lot_number)<>'' and b.expires_on>(now() at time zone 'Africa/Maputo')::date
    and not exists(select 1 from public.pronto_pharmacy_lot_holds h
                   where h.batch_id=b.id and h.business_id=p_business and h.active)
  order by b.product_id,b.expires_on,b.received_at,b.id
 ) lots);
end $$;
create or replace function public.pronto_pharmacy_sale_lots(p_business uuid,p_branch uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select pronto_private.pharmacy_sale_lots(p_business,p_branch)
$$;
revoke all on function pronto_private.pharmacy_sale_lots(uuid,uuid),public.pronto_pharmacy_sale_lots(uuid,uuid) from public,anon;
grant execute on function pronto_private.pharmacy_sale_lots(uuid,uuid),public.pronto_pharmacy_sale_lots(uuid,uuid) to authenticated;

-- Read the existing transaction records so historical activity is included.
create or replace function pronto_private.operations_dashboard(
 p_business uuid,p_branch uuid,p_start date,p_end date,p_category text,
 p_before_at timestamptz,p_before_key text
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 v_role text:=pronto_private.member_role(p_business);
 v_today date:=(now() at time zone 'Africa/Maputo')::date;
 v_service boolean:=pronto_private.restaurant_enabled(p_business);
 v_start timestamptz;
 v_end timestamptz;
 v_page_size constant integer:=30;
begin
 if coalesce(v_role,'') not in ('owner','manager') then
  raise exception 'operations_access_denied' using errcode='42501';
 end if;
 if p_branch is not null and not exists(select 1 from public.pronto_branches b
  where b.business_id=p_business and b.id=p_branch
   and (v_role='owner' or pronto_private.branch_allowed(p_business,b.id))) then
  raise exception 'operations_branch_denied' using errcode='42501';
 end if;
 if p_start is null or p_end is null or not isfinite(p_start) or not isfinite(p_end)
  or p_start<date '2000-01-01' or p_end>v_today or p_end-p_start not between 0 and 30 then
  raise exception 'operations_invalid_period' using errcode='22023';
 end if;
 if p_category is null or p_category not in ('all','sales','cash','stock','finance','restaurant')
  or (p_before_at is null)<>(p_before_key is null)
  or (p_before_key is not null and length(p_before_key)>90) then
  raise exception 'operations_invalid_filter' using errcode='22023';
 end if;
 v_start:=p_start::timestamp at time zone 'Africa/Maputo';
 v_end:=(p_end+1)::timestamp at time zone 'Africa/Maputo';

 return (
  with allowed as materialized (
   select b.id,b.name,b.active from public.pronto_branches b
   where b.business_id=p_business and (v_role='owner' or pronto_private.branch_allowed(p_business,b.id))
  ), scope as materialized (
   select * from allowed where p_branch is null or id=p_branch
  ), events(category,kind,id,at,branch_id,actor_id,amount_cents,detail) as (
   select 'sales','sale',s.id,s.created_at,s.branch_id,s.seller_id,s.total_cents,null::text
   from public.pronto_sales s join scope b on b.id=s.branch_id
   where p_category in ('all','sales') and s.business_id=p_business and s.created_at>=v_start and s.created_at<v_end
   union all
   select 'sales','return',r.id,r.created_at,r.branch_id,r.actor_id,r.amount_cents,null
   from public.pronto_return_headers r join scope b on b.id=r.branch_id
   where p_category in ('all','sales') and r.business_id=p_business and r.created_at>=v_start and r.created_at<v_end
   union all
   select 'sales','legacy_return',r.id,r.created_at,s.branch_id,r.actor_id,r.total_cents,null
   from public.pronto_refunds r join public.pronto_sales s on s.id=r.sale_id and s.business_id=r.business_id
   join scope b on b.id=s.branch_id
   where p_category in ('all','sales') and r.business_id=p_business and r.created_at>=v_start and r.created_at<v_end
   union all
   select 'cash',x.kind,s.id,x.at,s.branch_id,x.actor,x.amount,s.device_id
   from public.pronto_cash_sessions s join scope b on b.id=s.branch_id
   cross join lateral (values
    ('cash_open',s.opened_at,s.operator_id,s.opening_cash_cents),
    ('cash_close_requested',s.close_requested_at,s.close_requested_by,null::bigint),
    ('cash_close',s.closed_at,coalesce(s.closed_by,s.emergency_closed_by,s.operator_id),s.counted_cash_cents)
   ) x(kind,at,actor,amount)
   where p_category in ('all','cash') and s.business_id=p_business and x.at>=v_start and x.at<v_end
   union all
   select 'cash',case when m.direction='in' then 'cash_in' else 'cash_out' end,
    m.id,m.created_at,s.branch_id,m.actor_id,m.amount_cents,s.device_id
   from public.pronto_cash_movements m
   join public.pronto_cash_sessions s on s.id=m.session_id and s.business_id=m.business_id
   join scope b on b.id=s.branch_id
   where p_category in ('all','cash') and m.business_id=p_business and m.created_at>=v_start and m.created_at<v_end
   union all
   select 'cash',x.kind,h.session_id,x.at,h.branch_id,x.actor,null,h.terminal
   from pronto_private.shift_handovers h join scope b on b.id=h.branch_id
   cross join lateral (values
    ('shift_submitted',h.submitted_at,h.outgoing_id),('shift_received',h.received_at,h.incoming_id)
   ) x(kind,at,actor)
   where p_category in ('all','cash') and h.business_id=p_business and x.at>=v_start and x.at<v_end
   union all
   select 'stock',x.kind,t.id,x.at,coalesce(b.id,other.id),
    case when actor_branch.id is not null then x.actor end,null,
    case when route_src.id is not null and route_dst.id is not null then route_src.name||' → '||route_dst.name end
   from public.pronto_stock_transfers t
   cross join lateral (values
    ('transfer_sent',t.created_at,t.sent_by,t.source_branch_id,t.target_branch_id),
    ('transfer_received',t.received_at,t.received_by,t.target_branch_id,t.source_branch_id),
    ('transfer_cancelled',t.cancelled_at,t.cancelled_by,t.source_branch_id,t.target_branch_id)
   ) x(kind,at,actor,branch,other_branch)
   left join scope b on b.id=x.branch left join scope other on other.id=x.other_branch
   left join allowed actor_branch on actor_branch.id=x.branch
   left join allowed route_src on route_src.id=t.source_branch_id
   left join allowed route_dst on route_dst.id=t.target_branch_id
   where p_category in ('all','stock') and t.business_id=p_business
    and (b.id is not null or other.id is not null) and x.at>=v_start and x.at<v_end
   union all
   select 'stock','restock_requested',r.id,r.created_at,coalesce(tgt.id,src.id),case when actor_branch.id is not null then r.requested_by end,null,r.product_name
   from pronto_private.restock_requests r
   left join scope src on src.id=r.source_branch_id left join scope tgt on tgt.id=r.target_branch_id
   left join allowed actor_branch on actor_branch.id=r.target_branch_id
   where p_category in ('all','stock') and r.business_id=p_business
    and (src.id is not null or tgt.id is not null) and r.created_at>=v_start and r.created_at<v_end
   union all
   select 'stock',case when a.event='stock.restock_approve' then 'restock_approved' else 'restock_rejected' end,
    a.id,a.created_at,b.id,a.actor_id,null,null
   from public.pronto_audit_events a join scope b on b.id::text=a.payload->>'branch_id'
   where p_category in ('all','stock') and a.business_id=p_business
    and a.event in ('stock.restock_approve','stock.restock_reject') and a.created_at>=v_start and a.created_at<v_end
   union all
   select 'stock',x.kind,i.id,x.at,i.branch_id,x.actor,null,i.product_name
   from pronto_private.stock_usage_incidents i join scope b on b.id=i.branch_id
   cross join lateral (values ('stock_usage_reported',i.created_at,i.reported_by),
    (case when i.status='approved' then 'stock_usage_approved' else 'stock_usage_rejected' end,i.reviewed_at,i.reviewed_by)
   ) x(kind,at,actor)
   where p_category in ('all','stock') and i.business_id=p_business and x.at>=v_start and x.at<v_end
   union all
   select 'stock','stock_adjusted',m.id,m.created_at,p.branch_id,m.actor_id,null,p.name
   from public.pronto_stock_movements m join public.pronto_products p on p.id=m.product_id and p.business_id=m.business_id
   join scope b on b.id=p.branch_id
   where p_category in ('all','stock') and m.business_id=p_business and m.kind='adjust'
    and m.created_at>=v_start and m.created_at<v_end
   union all
   select 'finance','purchase',p.id,p.created_at,p.branch_id,p.created_by,p.total_cents,null
   from public.pronto_purchases p join scope b on b.id=p.branch_id
   where p_category in ('all','finance') and p.business_id=p_business and p.created_at>=v_start and p.created_at<v_end
   union all
   select 'finance','expense',e.id,e.created_at,e.branch_id,e.operator_id,e.amount_cents,null
   from public.pronto_expenses e join scope b on b.id=e.branch_id
   where p_category in ('all','finance') and e.business_id=p_business and e.created_at>=v_start and e.created_at<v_end
   union all
   select 'finance','debt_payment',p.id,p.created_at,s.branch_id,p.operator_id,p.amount_cents,null
   from public.pronto_debt_payments p join public.pronto_cash_sessions s on s.id=p.session_id and s.business_id=p.business_id
   join scope b on b.id=s.branch_id
   where p_category in ('all','finance') and p.business_id=p_business and p.created_at>=v_start and p.created_at<v_end
   union all
   select 'restaurant',x.kind,t.id,x.at,t.branch_id,x.actor,null,m.name
   from pronto_private.restaurant_tabs t join scope b on b.id=t.branch_id
   left join pronto_private.restaurant_tables m on m.id=t.table_id
   left join public.pronto_sales sale on sale.id=t.sale_id and sale.business_id=t.business_id
   cross join lateral (values
    ('table_open',t.opened_at,t.opened_by),('bill_requested',t.bill_requested_at,t.bill_requested_by),
    (case when t.state='paid' then 'table_paid' else 'table_cancelled' end,t.closed_at,sale.seller_id)
   ) x(kind,at,actor)
   where v_service and p_category in ('all','restaurant') and t.business_id=p_business and x.at>=v_start and x.at<v_end
   union all
   select 'restaurant',x.kind,i.id,x.at,t.branch_id,x.actor,null,concat_ws(' · ',m.name,i.product_name)
   from pronto_private.restaurant_tab_items i
   join pronto_private.restaurant_tabs t on t.id=i.tab_id join scope b on b.id=t.branch_id
   left join pronto_private.restaurant_tables m on m.id=t.table_id
   cross join lateral (values
    ('order_sent',i.added_at,i.added_by),('order_preparing',i.kitchen_started_at,
     case when i.kitchen_status='preparing' then i.kitchen_updated_by end),
    ('order_ready',case when i.kitchen_status='ready' then i.kitchen_updated_at end,i.kitchen_updated_by),
    ('order_delivered',i.delivered_at,i.delivered_by),
    ('order_cancelled',case when i.counter_status='cancelled' then coalesce(i.cancel_reviewed_at,i.cancel_requested_at) end,
     coalesce(i.cancel_reviewed_by,i.cancelled_by))
   ) x(kind,at,actor)
   where v_service and p_category in ('all','restaurant') and t.business_id=p_business and x.at>=v_start and x.at<v_end
  ), keyed as (
   select e.*,e.kind||':'||e.id as key from events e
  ), page as materialized (
   select * from keyed
   where p_before_at is null or (at,key)<(p_before_at,p_before_key)
   order by at desc,key desc limit v_page_size+1
  ), feed as (
   select e.key,e.category,e.kind,e.at,e.id,b.name as branch_name,
    case when e.actor_id is not null then coalesce(nullif(btrim(p.display_name),''),'Operador') end as actor_name,
    e.amount_cents,e.detail
   from (select * from page order by at desc,key desc limit v_page_size) e
   join scope b on b.id=e.branch_id left join public.pronto_profiles p on p.user_id=e.actor_id
  )
  select jsonb_build_object(
   'as_of',now(), 'branches',coalesce((select jsonb_agg(to_jsonb(b) order by b.active desc,b.name,b.id) from allowed b),'[]'::jsonb),
   'events',coalesce((select jsonb_agg(to_jsonb(f) order by f.at desc,f.key desc) from feed f),'[]'::jsonb),
   'has_more',(select count(*)>v_page_size from page),
   'pending',jsonb_build_object(
    'cash_open',(select count(*) from public.pronto_cash_sessions s join scope b on b.id=s.branch_id
     where s.business_id=p_business and s.status='open'),
    'shift_pending',(select count(*) from pronto_private.shift_handovers h join scope b on b.id=h.branch_id
     where h.business_id=p_business and h.received_at is null),
    'transfers',(select count(*) from public.pronto_stock_transfers t where t.business_id=p_business and t.status='in_transit'
     and (exists(select 1 from scope b where b.id=t.source_branch_id) or exists(select 1 from scope b where b.id=t.target_branch_id))),
    'restock',(select count(*) from pronto_private.restock_requests r where r.business_id=p_business
     and r.transfer_id is null and r.rejected_by is null
     and (exists(select 1 from scope b where b.id=r.source_branch_id) or exists(select 1 from scope b where b.id=r.target_branch_id))),
    'stock_reviews',(select count(*) from pronto_private.stock_usage_incidents i join scope b on b.id=i.branch_id
     where i.business_id=p_business and i.status='pending'),
    'kitchen',(select count(*) from pronto_private.restaurant_tab_items i join pronto_private.restaurant_tabs t on t.id=i.tab_id
     join scope b on b.id=t.branch_id where v_service and t.business_id=p_business and t.state='open' and i.kitchen_status in ('queued','preparing')),
    'bills',(select count(*) from pronto_private.restaurant_tabs t join scope b on b.id=t.branch_id
     where v_service and t.business_id=p_business and t.state='open' and t.bill_requested_at is not null),
    'counter',(select count(*) from pronto_private.restaurant_tab_items i join pronto_private.restaurant_tabs t on t.id=i.tab_id
     join scope b on b.id=t.branch_id where v_service and t.business_id=p_business and t.state='open' and i.counter_status in ('pending','cancel_review'))
   )
  )
 );
end $$;

-- Apply the same module boundary to the premium menu, recipe, ETA and
-- guest order checks. Retain the existing entry points and grants.
CREATE OR REPLACE FUNCTION public.pronto_restaurant_recipe(p_action text, p_business uuid, p_branch uuid, p_product uuid, p_expected_revision integer DEFAULT NULL::integer, p_operation uuid DEFAULT NULL::uuid, p_yield numeric DEFAULT NULL::numeric, p_ingredients jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); role_name text; target public.pronto_products%rowtype;
 ingredient public.pronto_products%rowtype; saved pronto_private.restaurant_recipe_versions%rowtype;
 rev integer; line jsonb; normalized jsonb:='[]'::jsonb; req jsonb; ingredient_id uuid;
 qty numeric; factor numeric; stock_qty numeric; unit_cost numeric; line_cost numeric;
 total numeric:=0; complete_cost boolean:=true; seen uuid[]:='{}'::uuid[];
begin
 role_name:=pronto_private.member_role(p_business);
 if actor is null or role_name is null or role_name not in ('owner','manager') then
  raise exception 'restaurant_recipe_access_denied' using errcode='42501'; end if;
 perform pronto_private.require_branch(p_business,p_branch);
 if not exists(select 1 from public.pronto_businesses b join public.pronto_branches br on br.business_id=b.id
  where b.id=p_business and b.business_type='restaurant' and pronto_private.restaurant_enabled(b.id) and br.id=p_branch and br.active) then
  raise exception 'restaurant_recipe_access_denied' using errcode='42501'; end if;
 if p_product is null or p_action is null or p_action not in ('get','history','save') then
  raise exception 'restaurant_recipe_invalid' using errcode='22023'; end if;
 select * into target from public.pronto_products p where p.id=p_product and p.business_id=p_business and p.branch_id=p_branch;
 if not found then raise exception 'restaurant_recipe_access_denied' using errcode='42501'; end if;
 if p_action='get' then
  select * into saved from pronto_private.restaurant_recipe_versions r where r.business_id=p_business and r.branch_id=p_branch
   and r.product_id=p_product order by r.revision desc limit 1;
  return jsonb_build_object('recipe',case when saved.id is not null then to_jsonb(saved)-'request_data' else null end);
 elsif p_action='history' then
  return jsonb_build_object('versions',coalesce((select jsonb_agg(to_jsonb(v)-'request_data' order by v.revision desc)
   from (select * from pronto_private.restaurant_recipe_versions r where r.business_id=p_business and r.branch_id=p_branch
     and r.product_id=p_product order by r.revision desc limit 50) v),'[]'::jsonb));
 end if;
 if p_operation is null or p_expected_revision is null or p_expected_revision<0 or p_yield is null
  or p_yield::text in ('NaN','Infinity','-Infinity') or p_yield<=0 or p_yield>10000
  or p_yield<>round(p_yield,3) or jsonb_typeof(p_ingredients) is distinct from 'array'
  or pg_column_size(p_ingredients)>24000 then raise exception 'restaurant_recipe_invalid' using errcode='22023'; end if;
 if jsonb_array_length(p_ingredients) not between 1 and 100 then
  raise exception 'restaurant_recipe_invalid' using errcode='22023'; end if;
 req:=jsonb_build_object('product',p_product,'expected_revision',p_expected_revision,'yield',p_yield,'ingredients',p_ingredients);
 perform pg_advisory_xact_lock(hashtextextended('restaurant-recipes:'||p_branch::text,0));
 select * into saved from pronto_private.restaurant_recipe_versions r where r.business_id=p_business and r.branch_id=p_branch and r.operation_id=p_operation;
 if found then
  if saved.request_data is distinct from req or saved.created_by is distinct from actor then
   raise exception 'restaurant_recipe_conflict' using errcode='40001'; end if;
  return jsonb_build_object('recipe',to_jsonb(saved)-'request_data','duplicate',true);
 end if;
 select coalesce(max(r.revision),0) into rev from pronto_private.restaurant_recipe_versions r
  where r.business_id=p_business and r.branch_id=p_branch and r.product_id=p_product;
 if rev<>p_expected_revision then raise exception 'restaurant_recipe_conflict' using errcode='40001'; end if;
 -- Phase 12.2 supports flat recipes only; exclude nested dependencies in either direction.
 if exists(select 1 from (select distinct on (r.product_id) r.ingredients from pronto_private.restaurant_recipe_versions r
   where r.business_id=p_business and r.branch_id=p_branch order by r.product_id,r.revision desc) latest
   cross join lateral jsonb_array_elements(latest.ingredients) el
   where el->>'product_id'=p_product::text) then
  raise exception 'restaurant_recipe_nested_unsupported' using errcode='22023'; end if;
 perform 1 from public.pronto_products p where p.business_id=p_business and p.branch_id=p_branch
  and (p.id=p_product or p.id::text in(select lower(el->>'product_id') from jsonb_array_elements(p_ingredients) el))
  order by p.id for share;
 select * into target from public.pronto_products p where p.id=p_product and p.business_id=p_business and p.branch_id=p_branch and p.active;
 if not found then raise exception 'restaurant_recipe_product_unavailable' using errcode='22023'; end if;
 for line in select value from jsonb_array_elements(p_ingredients) loop
  if jsonb_typeof(line) is distinct from 'object' or (line-'product_id'-'quantity'-'unit')<>'{}'::jsonb
   or coalesce(line->>'product_id','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
   or coalesce(line->>'quantity','') !~ '^[0-9]{1,7}(\.[0-9]{1,3})?$'
   or coalesce(line->>'unit','')='' then raise exception 'restaurant_recipe_invalid_ingredient' using errcode='22023'; end if;
  ingredient_id:=(line->>'product_id')::uuid; qty:=(line->>'quantity')::numeric;
  if ingredient_id=p_product or ingredient_id=any(seen) or qty<=0 or qty>1000000 then
   raise exception 'restaurant_recipe_invalid_ingredient' using errcode='22023'; end if;
  select * into ingredient from public.pronto_products p where p.id=ingredient_id and p.business_id=p_business
   and p.branch_id=p_branch and p.active;
  if not found then raise exception 'restaurant_recipe_invalid_ingredient' using errcode='22023'; end if;
  if exists(select 1 from pronto_private.restaurant_recipe_versions r where r.business_id=p_business and r.branch_id=p_branch
   and r.product_id=ingredient_id) then raise exception 'restaurant_recipe_nested_unsupported' using errcode='22023'; end if;
  if jsonb_typeof(line->'unit') is distinct from 'string' then raise exception 'restaurant_recipe_invalid_unit' using errcode='22023'; end if;
  factor:=pronto_private.restaurant_recipe_unit_factor(line->>'unit',ingredient.unit);
  stock_qty:=qty*factor;
  if factor is null or stock_qty<=0 or stock_qty>1000000 or stock_qty<>round(stock_qty,3) or (not ingredient.allow_fractional and stock_qty<>trunc(stock_qty)) then
   raise exception 'restaurant_recipe_invalid_unit' using errcode='22023'; end if;
  -- Weighted cost of currently valid lots. Unknown/zero cost must never be silently treated as free.
  select case when count(*)>0 and bool_and(b.unit_cost_cents>0) then sum(b.qty*b.unit_cost_cents)/sum(b.qty) end
   into unit_cost from public.pronto_batches b where b.business_id=p_business and b.product_id=ingredient_id
    and b.qty>0 and (b.expires_on is null or b.expires_on>(now() at time zone 'Africa/Maputo')::date);
  line_cost:=stock_qty*unit_cost;
  if line_cost is null then complete_cost:=false; else total:=total+line_cost; end if;
  normalized:=normalized||jsonb_build_array(jsonb_build_object('product_id',ingredient_id,'name',ingredient.name,
   'quantity',qty,'unit',line->>'unit','stock_quantity',stock_qty,'stock_unit',ingredient.unit,
   'unit_cost_cents',unit_cost,'line_cost_cents',line_cost));
  seen:=array_append(seen,ingredient_id);
 end loop;
 insert into pronto_private.restaurant_recipe_versions(business_id,branch_id,product_id,revision,operation_id,request_data,
  yield_portions,ingredients,batch_cost_cents,portion_cost_cents,created_by)
 values(p_business,p_branch,p_product,rev+1,p_operation,req,p_yield,normalized,
  case when complete_cost then round(total,2) end,case when complete_cost then round(total/p_yield,2) end,actor)
 returning * into saved;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload) values(p_business,actor,'restaurant.recipe_saved',
  jsonb_build_object('branch_id',p_branch,'product_id',p_product,'recipe_id',saved.id,'revision',saved.revision,'cost_complete',complete_cost));
 return jsonb_build_object('recipe',to_jsonb(saved)-'request_data','duplicate',false);
end $function$;

CREATE OR REPLACE FUNCTION pronto_private.restaurant_eta_role(p_business uuid, p_branch uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare role text:=pronto_private.active_member_role(p_business);
begin
 if auth.uid() is null or coalesce(role,'') not in ('owner','manager','cashier','comanda','kitchen')
  or not pronto_private.branch_allowed(p_business,p_branch) or not exists(
   select 1 from public.pronto_businesses b join public.pronto_branches f on f.business_id=b.id
   where b.id=p_business and f.id=p_branch and b.business_type='restaurant' and pronto_private.restaurant_enabled(b.id) and b.status='active' and f.active) then
  raise exception 'restaurant_access_denied' using errcode='42501'; end if;
 -- An expired add-on may still finish accepted service. It cannot configure new
 -- service or estimate a new guest cart without an active entitlement.
 if pronto_private.restaurant_premium_state(p_business,p_branch)<>'active' and not exists(
  select 1 from pronto_private.restaurant_guest_orders o join pronto_private.restaurant_tabs t on t.id=o.tab_id
   where o.business_id=p_business and o.branch_id=p_branch and o.status in ('accepted','partially_accepted') and t.state='open') then
  raise exception 'restaurant_premium_required' using errcode='42501'; end if;
 return role;
end $function$;

CREATE OR REPLACE FUNCTION pronto_private.restaurant_order_can_read(s pronto_private.restaurant_guest_sessions)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select s.status='authorized' and s.credential_rotated and s.expires_at>now()
  and exists(select 1 from pronto_private.restaurant_table_qr where table_id=s.table_id and slug=s.qr_slug and active)
  and exists(select 1 from pronto_private.restaurant_tabs where id=s.tab_id and state='open')
  and exists(select 1 from public.pronto_businesses b join public.pronto_branches f on f.business_id=b.id
   where b.id=s.business_id and f.id=s.branch_id and b.status='active' and b.business_type='restaurant' and pronto_private.restaurant_enabled(b.id) and f.active)
$function$;

CREATE OR REPLACE FUNCTION pronto_private.restaurant_premium_state(p_business uuid, p_branch uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce((select case
 when b.business_type<>'restaurant' or not pronto_private.restaurant_enabled(b.id) or b.status<>'active' or not f.active then 'inactive'
 when e.status='suspended' then 'suspended'
 when e.status='inactive' then 'inactive'
 when e.ends_at<=now() then 'expired'
 when e.starts_at>now() or not exists(select 1 from public.pronto_subscriptions s where s.business_id=b.id and not s.cancelled and s.expires_at>now()) then 'inactive'
 when e.modality='demo' then 'demo'
 else 'active' end
 from pronto_private.restaurant_entitlements e join public.pronto_businesses b on b.id=e.business_id
 join public.pronto_branches f on f.business_id=e.business_id and f.id=e.branch_id
 where e.business_id=p_business and e.branch_id=p_branch),'inactive')
$function$;

-- Validate the registration map and permissions inside the migration.
do $$
begin
 if pronto_private.normalize_business_type('Bar')<>'restaurant'
    or pronto_private.normalize_business_type('Restaurante')<>'restaurant'
    or pronto_private.normalize_business_type('Farmácia')<>'pharmacy'
    or pronto_private.normalize_business_type('Loja')<>'general'
    or pronto_private.normalize_business_type('actividade desconhecida')<>'other'
    or exists(select 1 from public.pronto_businesses b
          where b.business_type is distinct from 'restaurant' and pronto_private.restaurant_enabled(b.id))
    or has_function_privilege('anon','public.pronto_set_restaurant_service(uuid,uuid,text)','EXECUTE')
    or has_function_privilege('anon','public.pronto_pharmacy_sale_lots(uuid,uuid)','EXECUTE')
    or has_function_privilege('authenticated','pronto_private.restaurant_enabled(uuid)','EXECUTE') then
   raise exception 'invalid_establishment_access';
 end if;
end $$;
