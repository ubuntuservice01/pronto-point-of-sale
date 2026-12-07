-- Phase 05: declared identity and immutable pending digital requests only.
-- Counter acceptance, tab items, preparation, stock and sales remain unchanged.
create unique index restaurant_guest_order_scope
 on pronto_private.restaurant_guest_sessions(business_id,branch_id,table_id,tab_id,id);

create table pronto_private.restaurant_guest_profiles (
 session_id uuid primary key references pronto_private.restaurant_guest_sessions(id),
 name text not null check(length(name) between 2 and 80),
 phone text not null check(phone ~ '^\+[1-9][0-9]{7,14}$'),
 notice_version text not null check(notice_version='restaurant-guest-v1'),
 verified boolean not null default false check(verified=false),
 accepted_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table pronto_private.restaurant_guest_orders (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null, branch_id uuid not null, table_id uuid not null, tab_id uuid not null,
 session_id uuid not null,
 request_key uuid not null,
 request_hash bytea not null check(octet_length(request_hash)=32),
 menu_revision integer not null check(menu_revision>0),
 status text not null default 'pending' check(status='pending'),
 items jsonb not null check(jsonb_typeof(items)='array' and jsonb_array_length(items) between 1 and 20),
 total_cents bigint not null check(total_cents between 1 and 999999999),
 customer_name text not null check(length(customer_name) between 2 and 80),
 phone text not null check(phone ~ '^\+[1-9][0-9]{7,14}$'),
 notice_version text not null check(notice_version='restaurant-guest-v1'),
 verified boolean not null default false check(verified=false),
 created_at timestamptz not null default now(),
 unique(session_id,request_key),
 foreign key(business_id,branch_id,table_id,tab_id,session_id)
  references pronto_private.restaurant_guest_sessions(business_id,branch_id,table_id,tab_id,id)
);
create index restaurant_guest_orders_queue on pronto_private.restaurant_guest_orders(business_id,branch_id,created_at desc,id);
create index restaurant_guest_orders_scope on pronto_private.restaurant_guest_orders(business_id,branch_id,table_id,tab_id,session_id);
alter table pronto_private.restaurant_guest_profiles enable row level security;
alter table pronto_private.restaurant_guest_orders enable row level security;
revoke all on pronto_private.restaurant_guest_profiles,pronto_private.restaurant_guest_orders from public,anon,authenticated;

-- Proof lookup is separate from the write gate: an exact duplicate can return
-- its original pending request after revocation, but cannot create a new one.
create function pronto_private.restaurant_order_session(p_slug uuid,p_secret text,p_write boolean)
returns pronto_private.restaurant_guest_sessions language plpgsql security definer set search_path='' as $$
declare s pronto_private.restaurant_guest_sessions%rowtype; h bytea;
begin
 perform pronto_private.restaurant_guest_require_post();
 if coalesce(p_secret,'') !~ '^[a-f0-9]{64}$' then raise exception 'restaurant_guest_denied' using errcode='42501'; end if;
 h:=extensions.digest(p_secret,'sha256');
 select * into s from pronto_private.restaurant_guest_sessions where qr_slug=p_slug and token_hash=h and credential_rotated;
 if not found then raise exception 'restaurant_guest_denied' using errcode='42501'; end if;
 if p_write then
  -- Consistent with menu publication (branch -> draft), Premium changes
  -- (branch -> entitlement), and access decisions (QR -> tab -> session).
  -- Reviewed against the installed conventional tab_pay path: it locks the
  -- tab, cash session and ordered products, then FEFO lots; require_branch,
  -- membership and fiscal helpers only read business/branch rows. Its FK
  -- KEY SHARE checks are compatible with the SHARE locks below. Audit sealing
  -- locks audit_chain_heads, not the public business/branch rows.
  perform pg_advisory_xact_lock(hashtextextended('restaurant-orders:'||s.branch_id::text,0));
  perform 1 from public.pronto_businesses where id=s.business_id for share;
  perform 1 from public.pronto_branches where business_id=s.business_id and id=s.branch_id for share;
  perform 1 from pronto_private.restaurant_entitlements where business_id=s.business_id and branch_id=s.branch_id for share;
  perform 1 from pronto_private.restaurant_table_qr where table_id=s.table_id for update;
  perform 1 from pronto_private.restaurant_tabs where id=s.tab_id for update;
 end if;
 -- A lookup waits for a submit already using this session. It never manufactures
 -- an order; a client must retain its uncertain key when an order is absent.
 select * into s from pronto_private.restaurant_guest_sessions
  where id=s.id and qr_slug=p_slug and token_hash=h and credential_rotated for update;
 if not found then raise exception 'restaurant_guest_denied' using errcode='42501'; end if;
 return s;
end $$;
revoke all on function pronto_private.restaurant_order_session(uuid,text,boolean) from public,anon,authenticated;

create function pronto_private.restaurant_order_require_active(s pronto_private.restaurant_guest_sessions)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if pronto_private.restaurant_guest_state(s)->>'digital_enabled' is distinct from 'true' then
  raise exception 'restaurant_guest_unavailable' using errcode='42501'; end if;
end $$;
revoke all on function pronto_private.restaurant_order_require_active(pronto_private.restaurant_guest_sessions) from public,anon,authenticated;

-- Match the conventional POS's requirement for real, non-expired lots, without
-- reserving or deducting them. The submission also locks catalogue rows so normal
-- inventory operations cannot change stock halfway through its validation.
-- Existing validated pronto_product_fraction_unit_chk allows fractional sales
-- only for m/m²/kg/g/l/ml; INTEGER_UNITS (un/caixa/pacote/saco/rolo/par/conjunto)
-- therefore cannot have allow_fractional=true. Submission also checks the flag.
create function pronto_private.restaurant_order_stock(p_business uuid,p_product uuid,p_stock numeric)
returns numeric language sql stable security invoker set search_path='' as $$
 select least(p_stock,coalesce(sum(qty),0)) from public.pronto_batches
 where business_id=p_business and product_id=p_product and qty>0
  and (expires_on is null or expires_on>(now() at time zone 'Africa/Maputo')::date)
$$;
revoke all on function pronto_private.restaurant_order_stock(uuid,uuid,numeric) from public,anon,authenticated;

create function public.pronto_restaurant_guest_identify(p_slug uuid,p_secret text,p_name text,p_phone text,
 p_notice_version text,p_accepted boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s pronto_private.restaurant_guest_sessions%rowtype; n text:=btrim(coalesce(p_name,'')); ph text; changed boolean;
 previous pronto_private.restaurant_guest_profiles%rowtype;
begin
 s:=pronto_private.restaurant_order_session(p_slug,p_secret,true);
 perform pronto_private.restaurant_order_require_active(s);
 if length(n) not between 2 and 80 or n ~ '[[:cntrl:]]' or length(coalesce(p_phone,''))>40
  or coalesce(p_phone,'') !~ '^[+0-9 ().-]+$' or p_accepted is not true
  or p_notice_version is distinct from 'restaurant-guest-v1' then
  raise exception 'restaurant_identity_invalid' using errcode='22023'; end if;
 ph:=regexp_replace(p_phone,'[ ().-]','','g');
 if left(ph,2)='00' then ph:='+'||substr(ph,3); end if;
 if ph !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'restaurant_identity_invalid' using errcode='22023'; end if;
 select * into previous from pronto_private.restaurant_guest_profiles where session_id=s.id;
 if found and (previous.name,previous.phone,previous.notice_version) is distinct from (n,ph,p_notice_version)
  and previous.updated_at>now()-interval '5 seconds' then
  raise exception 'restaurant_identity_rate_limited' using errcode='P0001'; end if;
 insert into pronto_private.restaurant_guest_profiles(session_id,name,phone,notice_version)
 values(s.id,n,ph,p_notice_version)
 on conflict(session_id) do update set name=excluded.name,phone=excluded.phone,
  notice_version=excluded.notice_version,updated_at=now()
 where (restaurant_guest_profiles.name,restaurant_guest_profiles.phone,restaurant_guest_profiles.notice_version)
  is distinct from (excluded.name,excluded.phone,excluded.notice_version);
 changed:=found;
 if changed then
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
  values(s.business_id,null,'restaurant.guest_identity_declared',jsonb_build_object('branch_id',s.branch_id,
   'session_id',s.id,'notice_version',p_notice_version,'verified',false));
 end if;
 return jsonb_build_object('name',n,'phone',ph,'notice_version',p_notice_version,'verified',false);
end $$;
revoke all on function public.pronto_restaurant_guest_identify(uuid,text,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_guest_identify(uuid,text,text,text,text,boolean) to anon,authenticated;

create function public.pronto_restaurant_guest_catalog(p_slug uuid,p_secret text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s pronto_private.restaurant_guest_sessions%rowtype; d pronto_private.restaurant_menu_drafts%rowtype; pub jsonb;
begin
 s:=pronto_private.restaurant_order_session(p_slug,p_secret,false);
 perform pronto_private.restaurant_order_require_active(s);
 select * into d from pronto_private.restaurant_menu_drafts where business_id=s.business_id and branch_id=s.branch_id;
 if not found or d.published_revision is null then raise exception 'restaurant_order_unavailable' using errcode='22023'; end if;
 select content into pub from pronto_private.restaurant_menu_publications
  where business_id=s.business_id and branch_id=s.branch_id and revision=d.published_revision;
 return jsonb_build_object('revision',d.published_revision,'title',pub->>'title','color',pub->>'color','video',pub->>'video',
  'ordering_enabled',true,'identity',(select jsonb_build_object('name',name,'phone',phone,'notice_version',notice_version,'verified',false)
    from pronto_private.restaurant_guest_profiles where session_id=s.id),
  'items',coalesce((select jsonb_agg(jsonb_build_object('product_id',p.id,'name',item->>'name',
   'category',item->>'category','description',item->>'description','ingredients',item->>'ingredients','allergens',item->>'allergens',
   'minutes',item->'minutes','price_cents',item->'price_cents','unit',p.unit,'allow_fractional',p.allow_fractional,
   'available',coalesce((item->>'available')::boolean,false) and p.price_cents=(item->>'price_cents')::bigint
     and pronto_private.restaurant_order_stock(s.business_id,p.id,p.stock)>=case when p.allow_fractional then 0.001 else 1 end,
   'video',item->>'video','photo_path',case when p.photo_path=item->>'photo_path' then p.photo_path else null end,
   'extras',coalesce((select jsonb_agg(jsonb_build_object('index',idx-1,'name',e->>'name','price_cents',e->'price_cents') order by idx)
    from jsonb_array_elements(item->'extras') with ordinality as ex(e,idx)),'[]'::jsonb)) order by ord)
   from jsonb_array_elements(pub->'items') with ordinality as entries(item,ord)
   join public.pronto_products p on p.id=(item->>'product_id')::uuid and p.business_id=s.business_id
    and p.branch_id=s.branch_id and p.active),'[]'::jsonb));
end $$;
revoke all on function public.pronto_restaurant_guest_catalog(uuid,text) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_guest_catalog(uuid,text) to anon,authenticated;

create function pronto_private.restaurant_pending_order_state(o pronto_private.restaurant_guest_orders)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare s pronto_private.restaurant_guest_sessions%rowtype; t pronto_private.restaurant_tabs%rowtype;
 reason text; cancelled boolean:=false;
begin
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
 return jsonb_build_object('id',o.id,'key',o.request_key,'status',case when cancelled then 'cancelled' else 'pending' end,
  'actionable',reason is null,'invalid_reason',reason,'created_at',o.created_at,'menu_revision',o.menu_revision,
  'items',(select jsonb_agg(item-'fiscal_snapshot' order by ord) from jsonb_array_elements(o.items) with ordinality as x(item,ord)),
  'total_cents',o.total_cents,'duplicate',false);
end $$;
revoke all on function pronto_private.restaurant_pending_order_state(pronto_private.restaurant_guest_orders) from public,anon,authenticated;

-- Normal history ends with the browser's authorization. A caller retaining both
-- its rotated capability and the exact uncertain request UUID may recover only
-- that receipt, with all free-form customer notes removed.
create function pronto_private.restaurant_order_can_read(s pronto_private.restaurant_guest_sessions)
returns boolean language sql stable security invoker set search_path='' as $$
 select s.status='authorized' and s.credential_rotated and s.expires_at>now()
  and exists(select 1 from pronto_private.restaurant_table_qr where table_id=s.table_id and slug=s.qr_slug and active)
  and exists(select 1 from pronto_private.restaurant_tabs where id=s.tab_id and state='open')
  and exists(select 1 from public.pronto_businesses b join public.pronto_branches f on f.business_id=b.id
   where b.id=s.business_id and f.id=s.branch_id and b.status='active' and b.business_type='restaurant' and f.active)
$$;
revoke all on function pronto_private.restaurant_order_can_read(pronto_private.restaurant_guest_sessions) from public,anon,authenticated;

create function pronto_private.restaurant_order_receipt(o pronto_private.restaurant_guest_orders,p_recovery boolean)
returns jsonb language sql stable security invoker set search_path='' as $$
 select case when p_recovery then state||jsonb_build_object('items',
  (select jsonb_agg(item||jsonb_build_object('note','') order by ord)
   from jsonb_array_elements(state->'items') with ordinality as x(item,ord))) else state end
 from (select pronto_private.restaurant_pending_order_state(o) as state) response
$$;
revoke all on function pronto_private.restaurant_order_receipt(pronto_private.restaurant_guest_orders,boolean) from public,anon,authenticated;

create function public.pronto_restaurant_guest_orders(p_slug uuid,p_secret text,p_key uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s pronto_private.restaurant_guest_sessions%rowtype; can_read boolean;
begin
 s:=pronto_private.restaurant_order_session(p_slug,p_secret,false);
 can_read:=pronto_private.restaurant_order_can_read(s);
 if p_key is null and not can_read then raise exception 'restaurant_guest_unavailable' using errcode='42501'; end if;
 return jsonb_build_object('orders',coalesce((select jsonb_agg(pronto_private.restaurant_order_receipt(o,not can_read) order by o.created_at desc,o.id)
  from (select * from pronto_private.restaurant_guest_orders where session_id=s.id and (p_key is null or request_key=p_key)
   order by created_at desc,id limit 20) o),'[]'::jsonb));
end $$;
revoke all on function public.pronto_restaurant_guest_orders(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_guest_orders(uuid,text,uuid) to anon,authenticated;

create function public.pronto_restaurant_guest_submit(p_slug uuid,p_secret text,p_key uuid,p_menu_revision integer,
 p_items jsonb,p_expected_total_cents bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s pronto_private.restaurant_guest_sessions%rowtype; d pronto_private.restaurant_menu_drafts%rowtype;
 o pronto_private.restaurant_guest_orders%rowtype; profile pronto_private.restaurant_guest_profiles%rowtype;
 p public.pronto_products%rowtype; pub jsonb; item jsonb; entry jsonb; extra jsonb; ex jsonb;
 normal jsonb:='[]'; normalized_extras jsonb; snapshots jsonb:='[]'; snap_extras jsonb;
 qty numeric; all_qty numeric:=0; unit_total bigint; line_total bigint; total bigint:=0; extra_qty integer; idx integer;
 pid uuid; note text; seen integer[]; h bytea; tax jsonb;
begin
 perform pronto_private.restaurant_guest_require_post();
 if p_key is null or coalesce(p_menu_revision,0)<=0 or p_expected_total_cents is null or p_expected_total_cents not between 1 and 999999999
  or p_items is null or jsonb_typeof(p_items)<>'array' or octet_length(p_items::text)>50000
  or jsonb_array_length(p_items) not between 1 and 20 then raise exception 'restaurant_order_invalid' using errcode='22023'; end if;
 for item in select value from jsonb_array_elements(p_items) loop
  if jsonb_typeof(item)<>'object' or item-array['product_id','quantity','extras','note']<>'{}'::jsonb
   or coalesce(item->>'product_id','') !~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
   or coalesce(item->>'quantity','') !~ '^[0-9]{1,2}(\.[0-9]{1,3})?$'
   or jsonb_typeof(item->'extras') is distinct from 'array' or jsonb_array_length(item->'extras')>15
   or (item ? 'note' and jsonb_typeof(item->'note')<>'string') then raise exception 'restaurant_order_invalid' using errcode='22023'; end if;
  pid:=(item->>'product_id')::uuid;qty:=(item->>'quantity')::numeric;note:=btrim(coalesce(item->>'note',''));
  if qty<=0 or qty>20 or length(note)>300 or note ~ '[\x00-\x08\x0b\x0c\x0e-\x1f]' then
   raise exception 'restaurant_order_invalid' using errcode='22023'; end if;
  all_qty:=all_qty+qty;
  if all_qty>50 then raise exception 'restaurant_order_invalid' using errcode='22023'; end if;
  normalized_extras:='[]';seen:='{}';
  for extra in select value from jsonb_array_elements(item->'extras') loop
   if jsonb_typeof(extra)<>'object' or extra-array['index','quantity']<>'{}'::jsonb
    or coalesce(extra->>'index','') !~ '^[0-9]{1,2}$' or coalesce(extra->>'quantity','') !~ '^[1-5]$' then
    raise exception 'restaurant_order_invalid' using errcode='22023'; end if;
   idx:=(extra->>'index')::int;extra_qty:=(extra->>'quantity')::int;
   if idx>14 or idx=any(seen) then raise exception 'restaurant_order_invalid' using errcode='22023'; end if;
   seen:=array_append(seen,idx);
   normalized_extras:=normalized_extras||jsonb_build_array(jsonb_build_object('index',idx,'quantity',extra_qty));
  end loop;
  select coalesce(jsonb_agg(value order by (value->>'index')::int),'[]'::jsonb) into normalized_extras from jsonb_array_elements(normalized_extras);
  normal:=normal||jsonb_build_array(jsonb_build_object('product_id',pid,'quantity',trim_scale(qty),'extras',normalized_extras,'note',note));
 end loop;
 h:=extensions.digest(jsonb_build_object('menu_revision',p_menu_revision,'items',normal,'expected_total_cents',p_expected_total_cents)::text,'sha256');
 s:=pronto_private.restaurant_order_session(p_slug,p_secret,true);
 select * into o from pronto_private.restaurant_guest_orders where session_id=s.id and request_key=p_key;
 if found then
  if o.request_hash<>h then raise exception 'restaurant_order_conflict' using errcode='40001'; end if;
  return pronto_private.restaurant_order_receipt(o,not pronto_private.restaurant_order_can_read(s))||jsonb_build_object('duplicate',true);
 end if;
 perform pronto_private.restaurant_order_require_active(s);
 select * into profile from pronto_private.restaurant_guest_profiles where session_id=s.id;
 if not found then raise exception 'restaurant_identity_required' using errcode='22023'; end if;
 if exists(select 1 from pronto_private.restaurant_guest_orders where session_id=s.id and created_at>now()-interval '30 seconds')
  or (select count(*) from pronto_private.restaurant_guest_orders where session_id=s.id)>=10
  or (select count(*) from pronto_private.restaurant_guest_orders x where business_id=s.business_id and branch_id=s.branch_id
   and created_at>now()-interval '24 hours'
   and pronto_private.restaurant_pending_order_state(x)->>'status'='pending')>=500 then
  raise exception 'restaurant_order_rate_limited' using errcode='P0001'; end if;
 select * into d from pronto_private.restaurant_menu_drafts where business_id=s.business_id and branch_id=s.branch_id for share;
 if not found or d.published_revision is distinct from p_menu_revision then
  raise exception 'restaurant_order_menu_changed' using errcode='40001'; end if;
 select content into pub from pronto_private.restaurant_menu_publications
  where business_id=s.business_id and branch_id=s.branch_id and revision=p_menu_revision;
 perform 1 from public.pronto_products where business_id=s.business_id and branch_id=s.branch_id
  and id in(select (value->>'product_id')::uuid from jsonb_array_elements(normal)) order by id for share;
 for item in select value from jsonb_array_elements(normal) loop
  pid:=(item->>'product_id')::uuid;qty:=(item->>'quantity')::numeric;
  select * into p from public.pronto_products where id=pid and business_id=s.business_id and branch_id=s.branch_id and active;
  select value into entry from jsonb_array_elements(pub->'items') where value->>'product_id'=pid::text;
  if p.id is null or entry is null or not coalesce((entry->>'available')::boolean,false)
   or (not p.allow_fractional and qty<>trunc(qty)) then raise exception 'restaurant_order_unavailable' using errcode='22023'; end if;
  if p.price_cents<>(entry->>'price_cents')::bigint then raise exception 'restaurant_order_price_changed' using errcode='40001'; end if;
  if pronto_private.restaurant_order_stock(s.business_id,pid,p.stock)<
   (select sum((value->>'quantity')::numeric) from jsonb_array_elements(normal) where value->>'product_id'=pid::text) then
   raise exception 'restaurant_order_unavailable' using errcode='22023'; end if;
  unit_total:=p.price_cents;snap_extras:='[]';
  for extra in select value from jsonb_array_elements(item->'extras') loop
   idx:=(extra->>'index')::int;extra_qty:=(extra->>'quantity')::int;ex:=entry->'extras'->idx;
   if ex is null then raise exception 'restaurant_order_unavailable' using errcode='22023'; end if;
   unit_total:=unit_total+(ex->>'price_cents')::bigint*extra_qty;
   snap_extras:=snap_extras||jsonb_build_array(jsonb_build_object('index',idx,'name',ex->>'name','quantity',extra_qty,'price_cents',ex->'price_cents'));
  end loop;
  line_total:=round(qty*unit_total)::bigint;total:=total+line_total;
  if line_total<1 or total>999999999 then raise exception 'restaurant_order_invalid' using errcode='22023'; end if;
  -- Preserve existing fiscal configuration verbatim, without creating an invoice
  -- or inventing an applied rate for extras. Phase 06 must revalidate it.
  tax:=jsonb_build_object('product',jsonb_build_object('treatment',p.fiscal_treatment,'rate_bps',p.fiscal_rate_bps,'exemption_reason',p.fiscal_exemption_reason),
   'category_rule',(select jsonb_build_object('treatment',treatment,'rate_bps',rate_bps,'exemption_reason',exemption_reason)
    from public.pronto_fiscal_category_rules where business_id=s.business_id and category=p.category),
   'settings',(select jsonb_build_object('tax_regime',tax_regime,'prices_include_vat',prices_include_vat,'effective_from',effective_from,'default_rate_bps',default_rate_bps)
    from public.pronto_fiscal_settings where business_id=s.business_id));
  snapshots:=snapshots||jsonb_build_array(jsonb_build_object('product_id',pid,'name',entry->>'name','unit',p.unit,
   'quantity',trim_scale(qty),'price_cents',p.price_cents,'extras',snap_extras,'unit_total_cents',unit_total,
   'line_total_cents',line_total,'note',item->>'note','sector',entry->>'sector','minutes',entry->'minutes','fiscal_snapshot',tax));
 end loop;
 if total<>p_expected_total_cents then raise exception 'restaurant_order_total_changed' using errcode='40001'; end if;
 insert into pronto_private.restaurant_guest_orders(business_id,branch_id,table_id,tab_id,session_id,request_key,request_hash,
  menu_revision,items,total_cents,customer_name,phone,notice_version)
 values(s.business_id,s.branch_id,s.table_id,s.tab_id,s.id,p_key,h,p_menu_revision,snapshots,total,profile.name,profile.phone,profile.notice_version)
 returning * into o;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(s.business_id,null,'restaurant.guest_order_pending',jsonb_build_object('branch_id',s.branch_id,
  'session_id',s.id,'order_id',o.id,'tab_id',s.tab_id,'item_count',jsonb_array_length(snapshots),'total_cents',total));
 return pronto_private.restaurant_pending_order_state(o);
end $$;
revoke all on function public.pronto_restaurant_guest_submit(uuid,text,uuid,integer,jsonb,bigint) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_guest_submit(uuid,text,uuid,integer,jsonb,bigint) to anon,authenticated;

create function public.pronto_restaurant_guest_order_queue(p_business uuid,p_branch uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; total_rows bigint; pending bigint;
begin
 perform pronto_private.restaurant_counter_role(p_business,p_branch);
 with scoped as materialized (
  select o.*,pronto_private.restaurant_pending_order_state(o) snapshot
   from pronto_private.restaurant_guest_orders o where business_id=p_business and branch_id=p_branch
    and created_at>now()-interval '24 hours'
 ), relevant as materialized (
  select * from scoped where snapshot->>'status'='pending' or created_at>now()-interval '24 hours'
 ), page as (
  select * from relevant order by (snapshot->>'status'='pending') desc,created_at,id limit 500
 )
 select coalesce((select jsonb_agg(p.snapshot||jsonb_build_object('session_id',p.session_id,'table_id',p.table_id,
  'table_name',t.name,'reference',s.reference,'customer_name',p.customer_name,
  'phone_masked','•••• '||right(p.phone,4),'verified',false)
  order by (p.snapshot->>'status'='pending') desc,p.created_at,p.id)
  from page p join pronto_private.restaurant_tables t on t.id=p.table_id
  join pronto_private.restaurant_guest_sessions s on s.id=p.session_id),'[]'::jsonb),
  (select count(*) from relevant),(select count(*) from relevant where snapshot->>'status'='pending')
 into result,total_rows,pending;
 return jsonb_build_object('orders',result,'pending_count',pending,'visible_count',jsonb_array_length(result),'truncated',total_rows>500);
end $$;
revoke all on function public.pronto_restaurant_guest_order_queue(uuid,uuid) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_guest_order_queue(uuid,uuid) to authenticated;

comment on table pronto_private.restaurant_guest_orders is
 'Immutable pending digital intent, never a sale or stock reservation. Declared contact is unverified. Only scoped RPCs; terminal session/tab state makes pending intent effectively cancelled.';
