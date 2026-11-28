create table pronto_private.restaurant_tables (
 id uuid primary key,
 business_id uuid not null,
 branch_id uuid not null,
 name text not null check(length(name) between 1 and 60),
 foreign key(business_id,branch_id) references public.pronto_branches(business_id,id)
);
create unique index restaurant_tables_name on pronto_private.restaurant_tables(business_id,branch_id,lower(name));

create table pronto_private.restaurant_tabs (
 id uuid primary key,
 business_id uuid not null,
 branch_id uuid not null,
 table_id uuid references pronto_private.restaurant_tables(id),
 customer_label text,
 opened_by uuid not null references auth.users(id),
 opened_at timestamptz not null default now(),
 closed_at timestamptz,
 state text not null default 'open' check(state in ('open','paid','cancelled')),
 sale_id uuid unique references public.pronto_sales(id),
 payment_key uuid,
 payment_request jsonb,
 check(table_id is not null or customer_label is not null),
 foreign key(business_id,branch_id) references public.pronto_branches(business_id,id)
);
create unique index restaurant_tables_occupied on pronto_private.restaurant_tabs(table_id)
 where state='open' and table_id is not null;
create index restaurant_tabs_branch on pronto_private.restaurant_tabs(business_id,branch_id,state,opened_at desc);

create table pronto_private.restaurant_tab_items (
 id uuid primary key,
 tab_id uuid not null references pronto_private.restaurant_tabs(id),
 product_id uuid not null,
 product_name text not null,
 quantity numeric(16,3) not null check(quantity>0 and quantity<=1000000),
 unit text not null,
 added_by uuid not null references auth.users(id),
 added_at timestamptz not null default now(),
 kitchen_status text check(kitchen_status in ('queued','preparing','ready')),
 kitchen_note text,
 kitchen_updated_by uuid references auth.users(id),
 kitchen_updated_at timestamptz
);
create index restaurant_items_by_tab on pronto_private.restaurant_tab_items(tab_id,added_at,id);

alter table pronto_private.restaurant_tables enable row level security;
alter table pronto_private.restaurant_tabs enable row level security;
alter table pronto_private.restaurant_tab_items enable row level security;
revoke all on pronto_private.restaurant_tables,pronto_private.restaurant_tabs,pronto_private.restaurant_tab_items from public,anon,authenticated;

create function pronto_private.restaurant_role(p_business uuid,p_branch uuid)
returns text language plpgsql stable security definer set search_path='' as $$
declare v_role text:=pronto_private.member_role(p_business);
begin
 if coalesce(v_role,'') not in ('owner','manager','cashier') or
  not pronto_private.branch_allowed(p_business,p_branch) or not exists(
   select 1 from public.pronto_branches b join public.pronto_businesses c on c.id=b.business_id
   where b.id=p_branch and b.business_id=p_business and b.active and c.business_type<>'pharmacy') then
  raise exception 'restaurant_access_denied' using errcode='42501';
 end if;
 return v_role;
end $$;
revoke all on function pronto_private.restaurant_role(uuid,uuid) from public,anon,authenticated;

create function public.pronto_restaurant_snapshot(p_business uuid,p_branch uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_role text:=pronto_private.restaurant_role(p_business,p_branch);
begin
 return jsonb_build_object(
  'tables',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,
   'occupied',exists(select 1 from pronto_private.restaurant_tabs t where t.table_id=m.id and t.state='open'))
   order by m.name,m.id) from pronto_private.restaurant_tables m
   where m.business_id=p_business and m.branch_id=p_branch),'[]'::jsonb),
  'tabs',coalesce((select jsonb_agg(jsonb_build_object(
   'id',t.id,'label',coalesce(m.name,t.customer_label),'customer_label',t.customer_label,
   'state',t.state,'opened_at',t.opened_at,'closed_at',t.closed_at,'sale_id',t.sale_id,
   'total_cents',case when t.state='paid' then a.total_cents when t.state='open' then items.total end,
   'items',items.list) order by t.opened_at,t.id)
   from (select * from pronto_private.restaurant_tabs z where z.business_id=p_business and z.branch_id=p_branch
    and z.state='open'
    union all
    select * from (select * from pronto_private.restaurant_tabs z where z.business_id=p_business and z.branch_id=p_branch
     and z.state='paid' order by z.closed_at desc,z.id desc limit 20) recent) t
   left join pronto_private.restaurant_tables m on m.id=t.table_id
   left join public.pronto_sales a on a.business_id=t.business_id and a.id=t.sale_id
   cross join lateral (
    select coalesce((select sum(round(g.qty*p.price_cents))
     from (select product_id,sum(quantity) qty from pronto_private.restaurant_tab_items where tab_id=t.id group by product_id) g
     join public.pronto_products p on p.id=g.product_id and p.business_id=p_business and p.branch_id=p_branch),0) as total,
     coalesce((select jsonb_agg(jsonb_build_object(
      'id',i.id,'product_name',i.product_name,'quantity',i.quantity,'unit',i.unit,
      'kitchen_status',i.kitchen_status,'kitchen_note',i.kitchen_note,'added_at',i.added_at)
      order by i.added_at,i.id) from pronto_private.restaurant_tab_items i where i.tab_id=t.id),'[]'::jsonb) as list
   ) items),'[]'::jsonb));
end $$;
revoke all on function public.pronto_restaurant_snapshot(uuid,uuid) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_snapshot(uuid,uuid) to authenticated;

create function public.pronto_restaurant_action(p_action text,p_data jsonb)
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
  select * into v_p from public.pronto_products p where p.id=v_product and p.business_id=v_business
   and p.branch_id=v_branch and p.active;
  if not found or v_qty<=0 or v_qty>1000000 or
   (not v_p.allow_fractional and v_qty<>trunc(v_qty)) or
   (select count(*) from pronto_private.restaurant_tab_items where tab_id=v_tab_id)>=100 then
   raise exception 'restaurant_invalid_item' using errcode='22023';
  end if;
  insert into pronto_private.restaurant_tab_items(id,tab_id,product_id,product_name,quantity,unit,added_by,kitchen_status,kitchen_note)
  values(v_id,v_tab_id,v_product,v_p.name,v_qty,v_p.unit,v_actor,v_status,v_note);
  return jsonb_build_object('id',v_id);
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
  if exists(select 1 from pronto_private.restaurant_tab_items where tab_id=v_tab_id) then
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
  -- Preserve the regular checkout lock order before reading the final price.
  perform pg_advisory_xact_lock(hashtextextended(v_business::text||':'||v_id::text,0));
  if nullif(p_data->>'session_id','') is not null then
   perform 1 from public.pronto_cash_sessions s where s.id=(p_data->>'session_id')::uuid
    and s.business_id=v_business and s.branch_id=v_branch and s.operator_id=v_actor
    and s.status='open' and s.blocked_at is null and s.close_requested_at is null for update;
   if not found then raise exception 'cash_session_unavailable' using errcode='22023'; end if;
  end if;
  perform 1 from public.pronto_products p where p.business_id=v_business and p.branch_id=v_branch
   and p.id in (select product_id from pronto_private.restaurant_tab_items where tab_id=v_tab_id)
   order by p.id for update;
  select jsonb_agg(jsonb_build_object('product_id',g.product_id,'quantity',g.qty) order by g.product_id),
   sum(round(g.qty*p.price_cents))::bigint into v_items,v_total
  from (select product_id,sum(quantity) qty from pronto_private.restaurant_tab_items where tab_id=v_tab_id group by product_id) g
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
