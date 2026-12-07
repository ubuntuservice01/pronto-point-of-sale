-- Phase 08: follow-up uses the existing occupancy, guest capability and tab.
-- Calls never create orders, stock moves, sales or fiscal documents. A bill
-- request only sets the established table-wide bill_requested_at flag.
create table pronto_private.restaurant_service_requests (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null, branch_id uuid not null, table_id uuid not null, tab_id uuid not null,
 session_id uuid not null,
 kind text not null check(kind in ('waiter','cutlery','napkins','assistance','bill')),
 status text not null default 'pending' check(status in ('pending','acknowledged','resolved','cancelled')),
 revision integer not null default 1 check(revision>0),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 acknowledged_at timestamptz, acknowledged_by uuid references auth.users(id),
 resolved_at timestamptz, cancelled_at timestamptz, closed_by uuid references auth.users(id),
 reason text not null default '' check(length(reason)<=180),
 bill_cycle_at timestamptz,
 unique(business_id,branch_id,id),
 unique(id,business_id,branch_id,table_id,tab_id),
 foreign key(business_id,branch_id,table_id,tab_id,session_id)
  references pronto_private.restaurant_guest_sessions(business_id,branch_id,table_id,tab_id,id),
 check((kind='bill')=(bill_cycle_at is not null)),
 check((status='pending' and acknowledged_at is null and resolved_at is null and cancelled_at is null)
  or (status='acknowledged' and acknowledged_at is not null and resolved_at is null and cancelled_at is null)
  or (status='resolved' and resolved_at is not null and cancelled_at is null)
  or (status='cancelled' and cancelled_at is not null and resolved_at is null))
);
create unique index restaurant_service_active_session_kind
 on pronto_private.restaurant_service_requests(session_id,kind) where status in ('pending','acknowledged');
-- A bill is table-wide, but the response never discloses who requested it.
create unique index restaurant_service_bill_cycle
 on pronto_private.restaurant_service_requests(tab_id,bill_cycle_at) where kind='bill';
create index restaurant_service_scope
 on pronto_private.restaurant_service_requests(business_id,branch_id,table_id,tab_id,session_id);
create index restaurant_service_queue
 on pronto_private.restaurant_service_requests(business_id,branch_id,created_at,id) where status in ('pending','acknowledged');
create index restaurant_service_session_history on pronto_private.restaurant_service_requests(session_id,created_at desc,id);
create index restaurant_service_tab_active on pronto_private.restaurant_service_requests(tab_id) where status in ('pending','acknowledged');
create index restaurant_service_ack_actor on pronto_private.restaurant_service_requests(acknowledged_by);
create index restaurant_service_close_actor on pronto_private.restaurant_service_requests(closed_by);

-- A different key can refer to an already active call. Keeping every receipt
-- prevents a later retry from producing another call after that one is served.
create table pronto_private.restaurant_service_receipts (
 session_id uuid not null, request_key uuid not null,
 business_id uuid not null, branch_id uuid not null, table_id uuid not null, tab_id uuid not null,
 request_id uuid not null,
 request_hash bytea not null check(octet_length(request_hash)=32),
 response jsonb not null check(jsonb_typeof(response)='object' and octet_length(response::text)<=8192),
 created_at timestamptz not null default clock_timestamp(),
 primary key(session_id,request_key),
 foreign key(business_id,branch_id,table_id,tab_id,session_id)
  references pronto_private.restaurant_guest_sessions(business_id,branch_id,table_id,tab_id,id),
 foreign key(request_id,business_id,branch_id,table_id,tab_id)
  references pronto_private.restaurant_service_requests(id,business_id,branch_id,table_id,tab_id)
);
create index restaurant_service_receipt_scope
 on pronto_private.restaurant_service_receipts(business_id,branch_id,table_id,tab_id,session_id);
create index restaurant_service_receipt_request
 on pronto_private.restaurant_service_receipts(request_id,business_id,branch_id,table_id,tab_id);

create table pronto_private.restaurant_service_decisions (
 business_id uuid not null, branch_id uuid not null, request_key uuid not null,
 request_id uuid not null, actor_id uuid not null references auth.users(id),
 request_hash bytea not null check(octet_length(request_hash)=32),
 response jsonb not null check(jsonb_typeof(response)='object' and octet_length(response::text)<=8192),
 created_at timestamptz not null default clock_timestamp(),
 primary key(business_id,branch_id,request_key),
 foreign key(business_id,branch_id,request_id)
  references pronto_private.restaurant_service_requests(business_id,branch_id,id)
);
create index restaurant_service_decision_request on pronto_private.restaurant_service_decisions(business_id,branch_id,request_id);
create index restaurant_service_decision_actor on pronto_private.restaurant_service_decisions(actor_id);

alter table pronto_private.restaurant_service_requests enable row level security;
alter table pronto_private.restaurant_service_receipts enable row level security;
alter table pronto_private.restaurant_service_decisions enable row level security;
revoke all on pronto_private.restaurant_service_requests,pronto_private.restaurant_service_receipts,
 pronto_private.restaurant_service_decisions from public,anon,authenticated;

create function pronto_private.restaurant_service_guest_state(r pronto_private.restaurant_service_requests,p_key uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('id',r.id,'key',p_key,'kind',r.kind,'status',r.status,'revision',r.revision,
  'created_at',r.created_at,'updated_at',r.updated_at,'acknowledged_at',r.acknowledged_at,
  'resolved_at',r.resolved_at,'cancelled_at',r.cancelled_at)
$$;
create function pronto_private.restaurant_service_staff_state(r pronto_private.restaurant_service_requests)
returns jsonb language sql stable security invoker set search_path='' as $$
 select (pronto_private.restaurant_service_guest_state(r,null)-'key')||jsonb_build_object(
  'tab_id',r.tab_id,'table_id',r.table_id,'table_name',t.name,'reason',r.reason)
 from pronto_private.restaurant_tables t where t.id=r.table_id and t.business_id=r.business_id and t.branch_id=r.branch_id
$$;
-- Recovery proves the result of one known operation; it is not a new session
-- or permission to see current occupancy, staff identities or request history.
create function pronto_private.restaurant_service_recovery(p_request jsonb)
returns jsonb language sql immutable security invoker set search_path='' as $$
 select case when p_request is null then null else jsonb_build_object(
  'id',p_request->'id','key',p_request->'key','kind',p_request->'kind','status',p_request->'status',
  'revision',p_request->'revision','created_at',p_request->'created_at','updated_at',p_request->'updated_at',
  'acknowledged_at',p_request->'acknowledged_at','resolved_at',p_request->'resolved_at','cancelled_at',p_request->'cancelled_at') end
$$;
create function pronto_private.restaurant_service_allowed(s pronto_private.restaurant_guest_sessions)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare result jsonb:='[]'::jsonb;
begin
 if not pronto_private.restaurant_order_can_read(s) then return result; end if;
 -- Premium expiry must not interrupt help for a previously accepted order.
 if pronto_private.restaurant_premium_state(s.business_id,s.branch_id)='active' or exists(
  select 1 from pronto_private.restaurant_guest_orders o join pronto_private.restaurant_tab_items i on i.guest_order_id=o.id and i.tab_id=o.tab_id
  where o.session_id=s.id and o.tab_id=s.tab_id and o.status in ('accepted','partially_accepted')
   and i.counter_status is distinct from 'cancelled' and i.kitchen_status is distinct from 'cancelled'
 ) then result:='["waiter","cutlery","napkins","assistance"]'::jsonb; end if;
 -- Requesting the existing table's account remains possible after expiry.
 if exists(select 1 from pronto_private.restaurant_tab_items where tab_id=s.tab_id
  and counter_status is distinct from 'cancelled' and kitchen_status is distinct from 'cancelled') then
  result:=result||'"bill"'::jsonb;
 end if;
 return result;
end $$;
create function pronto_private.restaurant_service_bill(s pronto_private.restaurant_guest_sessions)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('requested',t.bill_requested_at is not null,'requested_at',t.bill_requested_at,
  'can_request',t.bill_requested_at is null and pronto_private.restaurant_service_allowed(s) ? 'bill')
 from pronto_private.restaurant_tabs t where t.id=s.tab_id and t.business_id=s.business_id and t.branch_id=s.branch_id
$$;
revoke all on function pronto_private.restaurant_service_guest_state(pronto_private.restaurant_service_requests,uuid),
 pronto_private.restaurant_service_staff_state(pronto_private.restaurant_service_requests),
 pronto_private.restaurant_service_recovery(jsonb),pronto_private.restaurant_service_allowed(pronto_private.restaurant_guest_sessions),
 pronto_private.restaurant_service_bill(pronto_private.restaurant_guest_sessions) from public,anon,authenticated;

create function public.pronto_restaurant_guest_service(p_slug uuid,p_secret text,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
<<guest_service>>
declare s pronto_private.restaurant_guest_sessions%rowtype; r pronto_private.restaurant_service_requests%rowtype;
 receipt pronto_private.restaurant_service_receipts%rowtype; t pronto_private.restaurant_tabs%rowtype;
 request_key uuid; request_kind text; confirmed boolean; request_hash bytea; result jsonb; entries jsonb;
 can_read boolean; duplicate boolean:=false; allowed jsonb; cycle_at timestamptz; participation bigint;
begin
 perform pronto_private.restaurant_guest_require_post();
 if coalesce(p_action,'') not in ('snapshot','request','lookup') or jsonb_typeof(p_data) is distinct from 'object'
  or octet_length(p_data::text)>1024 then raise exception 'restaurant_service_invalid' using errcode='22023'; end if;
 if p_action='snapshot' then
  if p_data<>'{}'::jsonb then raise exception 'restaurant_service_invalid' using errcode='22023'; end if;
 else
  if coalesce(p_data->>'key','') !~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then
   raise exception 'restaurant_service_invalid' using errcode='22023'; end if;
  request_key:=(p_data->>'key')::uuid;
  if p_action='lookup' and p_data-array['key']<>'{}'::jsonb then
   raise exception 'restaurant_service_invalid' using errcode='22023'; end if;
  if p_action='request' then
   request_kind:=p_data->>'kind';
   if coalesce(request_kind,'') not in ('waiter','cutlery','napkins','assistance','bill')
    or p_data-array['key','kind','confirmed']<>'{}'::jsonb
    or (p_data ? 'confirmed' and jsonb_typeof(p_data->'confirmed')<>'boolean') then
    raise exception 'restaurant_service_invalid' using errcode='22023'; end if;
   confirmed:=coalesce((p_data->>'confirmed')::boolean,false);
   if request_kind='bill' and not confirmed then raise exception 'restaurant_service_confirmation_required' using errcode='22023'; end if;
   request_hash:=extensions.digest(jsonb_build_object('kind',request_kind,'confirmed',confirmed)::text,'sha256');
  end if;
 end if;
 -- A write takes branch -> QR -> tab -> session locks, matching digital orders
 -- and the conventional tab closing path. Lookup/snapshot never write data.
 s:=pronto_private.restaurant_order_session(p_slug,p_secret,p_action='request');
 can_read:=pronto_private.restaurant_order_can_read(s);
 if p_action='snapshot' then
  if not can_read then raise exception 'restaurant_service_unavailable' using errcode='42501'; end if;
  select coalesce(jsonb_agg(pronto_private.restaurant_service_guest_state(req,own.request_key) order by req.created_at desc,req.id),'[]'::jsonb)
   into entries from pronto_private.restaurant_service_requests req join (
    select distinct on (rc.request_id) rc.request_id,rc.request_key from pronto_private.restaurant_service_receipts rc
    where rc.session_id=s.id order by rc.request_id,rc.created_at,rc.request_key
   ) own on own.request_id=req.id;
  return jsonb_build_object('version',1,'generated_at',now(),'session_id',s.id,'requests',entries,
   'bill',pronto_private.restaurant_service_bill(s),'allowed_kinds',pronto_private.restaurant_service_allowed(s),'has_more',false);
 end if;
 select * into receipt from pronto_private.restaurant_service_receipts rc where rc.session_id=s.id and rc.request_key=guest_service.request_key;
 if p_action='lookup' then
  return jsonb_build_object('request',case when receipt.request_id is null then null when can_read then receipt.response->'request'
    else pronto_private.restaurant_service_recovery(receipt.response->'request') end,
   'matched',receipt.request_id is not null,'recovery',not can_read);
 end if;
 if receipt.request_id is not null then
  if receipt.request_hash<>request_hash then raise exception 'restaurant_service_conflict' using errcode='40001'; end if;
  if can_read then return receipt.response||jsonb_build_object('duplicate',true); end if;
  return jsonb_build_object('request',pronto_private.restaurant_service_recovery(receipt.response->'request'),'duplicate',true,'recovery',true);
 end if;
 if not can_read then raise exception 'restaurant_service_unavailable' using errcode='42501'; end if;
 -- Idempotent reads precede all gates; new receipt keys remain bounded even
 -- when they merely refer to an active request and do not create another alert.
 if (select count(*) from pronto_private.restaurant_service_receipts where session_id=s.id)>=100 then
  raise exception 'restaurant_service_rate_limited' using errcode='P0001'; end if;
 select * into t from pronto_private.restaurant_tabs where id=s.tab_id;
 if request_kind='bill' and t.bill_requested_at is not null then
  select * into r from pronto_private.restaurant_service_requests
   where tab_id=s.tab_id and kind='bill' and bill_cycle_at=t.bill_requested_at;
  duplicate:=true;
 else
  select * into r from pronto_private.restaurant_service_requests
   where session_id=s.id and kind=request_kind and status in ('pending','acknowledged');
  duplicate:=r.id is not null;
 end if;
 -- No more than twenty distinct participated requests per browser. This also
 -- counts a table-wide bill originated by another authorized browser.
 if r.id is null or not exists(select 1 from pronto_private.restaurant_service_receipts where session_id=s.id and request_id=r.id) then
  select count(distinct request_id) into participation from pronto_private.restaurant_service_receipts where session_id=s.id;
  if participation>=20 then raise exception 'restaurant_service_rate_limited' using errcode='P0001'; end if;
 end if;
 if r.id is null then
  allowed:=pronto_private.restaurant_service_allowed(s);
  if not (allowed ? request_kind) then
   if request_kind='bill' then raise exception 'restaurant_service_empty' using errcode='22023'; end if;
   raise exception 'restaurant_service_unavailable' using errcode='42501';
  end if;
  if exists(select 1 from pronto_private.restaurant_service_requests where session_id=s.id and created_at>clock_timestamp()-interval '30 seconds') then
   raise exception 'restaurant_service_rate_limited' using errcode='P0001'; end if;
  if request_kind='bill' then
   cycle_at:=coalesce(t.bill_requested_at,clock_timestamp());
   if t.bill_requested_at is null then
    update pronto_private.restaurant_tabs set bill_requested_at=cycle_at,bill_requested_by=null where id=s.tab_id;
   end if;
  end if;
  insert into pronto_private.restaurant_service_requests(business_id,branch_id,table_id,tab_id,session_id,kind,bill_cycle_at)
   values(s.business_id,s.branch_id,s.table_id,s.tab_id,s.id,request_kind,cycle_at) returning * into r;
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(s.business_id,null,'restaurant.service_requested',jsonb_build_object('branch_id',s.branch_id,'tab_id',s.tab_id,
    'session_id',s.id,'request_id',r.id,'kind',request_kind));
 end if;
 result:=jsonb_build_object('request',pronto_private.restaurant_service_guest_state(r,request_key),'duplicate',duplicate,
  'bill',pronto_private.restaurant_service_bill(s));
 insert into pronto_private.restaurant_service_receipts(session_id,request_key,business_id,branch_id,table_id,tab_id,request_id,request_hash,response)
  values(s.id,request_key,s.business_id,s.branch_id,s.table_id,s.tab_id,r.id,request_hash,result);
 return result;
end $$;
revoke all on function public.pronto_restaurant_guest_service(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_guest_service(uuid,text,text,jsonb) to anon,authenticated;

create function public.pronto_restaurant_service_queue(p_business uuid,p_branch uuid,
 p_after_created_at timestamptz default null,p_after_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; page_size integer; next_page jsonb;
begin
 perform pronto_private.restaurant_role(p_business,p_branch);
 if (p_after_created_at is null)<>(p_after_id is null) or (p_after_created_at is not null and not isfinite(p_after_created_at)) then
  raise exception 'restaurant_service_cursor_invalid' using errcode='22023'; end if;
 with page as materialized (
  select r from pronto_private.restaurant_service_requests r
   where business_id=p_business and branch_id=p_branch and status in ('pending','acknowledged')
    and (p_after_created_at is null or (created_at,id)>(p_after_created_at,p_after_id))
   order by created_at,id limit 51
 ), visible as (select r from page order by (r).created_at,(r).id limit 50)
 select coalesce(jsonb_agg(pronto_private.restaurant_service_staff_state(r) order by (r).created_at,(r).id),'[]'::jsonb),
  (select count(*) from page) into result,page_size from visible;
 if page_size>50 then next_page:=jsonb_build_object('created_at',result->49->'created_at','id',result->49->'id'); end if;
 return jsonb_build_object('version',1,'generated_at',now(),'requests',result,
  'pending_count',(select count(*) from pronto_private.restaurant_service_requests where business_id=p_business and branch_id=p_branch and status='pending'),
  'acknowledged_count',(select count(*) from pronto_private.restaurant_service_requests where business_id=p_business and branch_id=p_branch and status='acknowledged'),
  'total_count',(select count(*) from pronto_private.restaurant_service_requests where business_id=p_business and branch_id=p_branch and status in ('pending','acknowledged')),
  'has_more',page_size>50,'next_cursor',next_page);
end $$;
revoke all on function public.pronto_restaurant_service_queue(uuid,uuid,timestamptz,uuid) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_service_queue(uuid,uuid,timestamptz,uuid) to authenticated;

create function public.pronto_restaurant_service_lookup(p_business uuid,p_branch uuid,p_request uuid,p_key uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r pronto_private.restaurant_service_requests%rowtype; receipt pronto_private.restaurant_service_decisions%rowtype;
begin
 perform pronto_private.restaurant_guest_require_post();
 perform pronto_private.restaurant_role(p_business,p_branch);
 if p_request is null or p_key is null then raise exception 'restaurant_service_invalid' using errcode='22023'; end if;
 select * into r from pronto_private.restaurant_service_requests where id=p_request and business_id=p_business and branch_id=p_branch for share;
 if not found then raise exception 'restaurant_access_denied' using errcode='42501'; end if;
 select * into receipt from pronto_private.restaurant_service_decisions where business_id=p_business and branch_id=p_branch
  and request_key=p_key and request_id=p_request and actor_id=auth.uid();
 return jsonb_build_object('request',receipt.response->'request','matched',receipt.request_id is not null);
end $$;
revoke all on function public.pronto_restaurant_service_lookup(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_service_lookup(uuid,uuid,uuid,uuid) to authenticated;

create function public.pronto_restaurant_service_decide(p_business uuid,p_branch uuid,p_request uuid,p_revision integer,
 p_action text,p_key uuid,p_reason text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
<<decide>>
declare r pronto_private.restaurant_service_requests%rowtype; receipt pronto_private.restaurant_service_decisions%rowtype;
 t pronto_private.restaurant_tabs%rowtype; reason text:=btrim(coalesce(p_reason,'')); h bytea; result jsonb; target text;
begin
 perform pronto_private.restaurant_guest_require_post();
 perform pronto_private.restaurant_role(p_business,p_branch);
 if p_request is null or p_key is null or coalesce(p_revision,0)<1 or coalesce(p_action,'') not in ('acknowledge','resolve','cancel')
  or length(reason)>180 or reason ~ '[[:cntrl:]]' then raise exception 'restaurant_service_invalid' using errcode='22023'; end if;
 if p_action='cancel' and length(reason)<3 then raise exception 'restaurant_service_reason_required' using errcode='22023'; end if;
 h:=extensions.digest(jsonb_build_object('request',p_request,'revision',p_revision,'action',p_action,'reason',reason,'actor',auth.uid())::text,'sha256');
 select * into r from pronto_private.restaurant_service_requests where id=p_request and business_id=p_business and branch_id=p_branch;
 if not found then raise exception 'restaurant_access_denied' using errcode='42501'; end if;
 -- The lifecycle trigger is tab -> request; staff decisions use the same order.
 select * into t from pronto_private.restaurant_tabs where id=r.tab_id and business_id=p_business and branch_id=p_branch for update;
 select * into r from pronto_private.restaurant_service_requests where id=p_request for update;
 select * into receipt from pronto_private.restaurant_service_decisions where business_id=p_business and branch_id=p_branch and request_key=p_key;
 if found then
  if receipt.request_hash<>h or receipt.actor_id<>auth.uid() then raise exception 'restaurant_service_conflict' using errcode='40001'; end if;
  return receipt.response||jsonb_build_object('duplicate',true);
 end if;
 if r.revision<>p_revision then raise exception 'restaurant_service_changed' using errcode='40001'; end if;
 if t.state<>'open' or r.status not in ('pending','acknowledged') or (p_action='acknowledge' and r.status<>'pending') then
  raise exception 'restaurant_service_closed' using errcode='22023'; end if;
 target:=case p_action when 'acknowledge' then 'acknowledged' when 'resolve' then 'resolved' else 'cancelled' end;
 update pronto_private.restaurant_service_requests set status=target,revision=revision+1,updated_at=clock_timestamp(),reason=decide.reason,
  acknowledged_at=case when target='acknowledged' then clock_timestamp() else acknowledged_at end,
  acknowledged_by=case when target='acknowledged' then auth.uid() else acknowledged_by end,
  resolved_at=case when target='resolved' then clock_timestamp() end,
  cancelled_at=case when target='cancelled' then clock_timestamp() end,
  closed_by=case when target in ('resolved','cancelled') then auth.uid() else closed_by end
  where id=p_request returning * into r;
 result:=jsonb_build_object('request',pronto_private.restaurant_service_staff_state(r),'duplicate',false);
 insert into pronto_private.restaurant_service_decisions(business_id,branch_id,request_key,request_id,actor_id,request_hash,response)
  values(p_business,p_branch,p_key,p_request,auth.uid(),h,result);
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
  values(p_business,auth.uid(),'restaurant.service_'||target,jsonb_build_object('branch_id',p_branch,'tab_id',r.tab_id,
   'request_id',r.id,'kind',r.kind,'revision',r.revision,'reason',reason));
 return result;
end $$;
revoke all on function public.pronto_restaurant_service_decide(uuid,uuid,uuid,integer,text,uuid,text) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_service_decide(uuid,uuid,uuid,integer,text,uuid,text) to authenticated;

create function pronto_private.restaurant_service_tab_lifecycle()
returns trigger language plpgsql security definer set search_path='' as $$
declare affected integer; target text;
begin
 if old.state='open' and new.state<>'open' then
  target:=case when new.state='paid' then 'resolved' else 'cancelled' end;
  update pronto_private.restaurant_service_requests set status=target,revision=revision+1,updated_at=clock_timestamp(),
   resolved_at=case when target='resolved' then clock_timestamp() end,
   cancelled_at=case when target='cancelled' then clock_timestamp() end,
   closed_by=auth.uid(),reason='Atendimento encerrado'
   where tab_id=new.id and business_id=new.business_id and branch_id=new.branch_id and status in ('pending','acknowledged');
 elsif old.bill_requested_at is not null and new.bill_requested_at is null then
  target:='cancelled';
  update pronto_private.restaurant_service_requests set status='cancelled',revision=revision+1,updated_at=clock_timestamp(),
   cancelled_at=clock_timestamp(),closed_by=auth.uid(),reason='Atendimento retomado'
   where tab_id=new.id and business_id=new.business_id and branch_id=new.branch_id and kind='bill' and status in ('pending','acknowledged');
 else return new;
 end if;
 get diagnostics affected=row_count;
 if affected>0 then
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(new.business_id,auth.uid(),'restaurant.service_tab_'||target,jsonb_build_object('branch_id',new.branch_id,
    'tab_id',new.id,'requests',affected,'tab_state',new.state));
 end if;
 return new;
end $$;
revoke all on function pronto_private.restaurant_service_tab_lifecycle() from public,anon,authenticated;
create trigger restaurant_service_tab_lifecycle after update of state,bill_requested_at on pronto_private.restaurant_tabs
 for each row execute function pronto_private.restaurant_service_tab_lifecycle();

comment on table pronto_private.restaurant_service_requests is
 'Phase 08 service calls on existing restaurant tabs. One active ordinary call per browser/kind; one table-wide bill per existing bill timestamp cycle. No direct app grants.';
comment on table pronto_private.restaurant_service_receipts is
 'Immutable response receipts per rotated guest session/key. Exact retries return the original snapshot; live status is read separately. Maximum 20 participated requests and 100 receipt keys per browser.';
comment on function public.pronto_restaurant_guest_service(uuid,text,text,jsonb) is
 'Intentional anonymous capability RPC, POST-only. Rotated proof and tenant/tab scope; ordinary calls require Premium or an accepted own order, bill remains available on valid sessions after Premium expiry. No guest totals or other customer identity.';

-- Tracking exposes cancellation explanations only on the caller's own lines.
-- Original confirmed totals stay immutable; clients can sum still-active lines
-- separately instead of treating cancelled products as amounts still payable.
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
  'service_status',case when i.counter_status='cancelled' or i.kitchen_status='cancelled' then 'cancelled'
   when i.delivered_at is not null then 'delivered' else i.kitchen_status end,
  'preparing_at',i.kitchen_started_at,'ready_at',i.kitchen_ready_at,'delivered_at',i.delivered_at,
  'cancelled_at',case when i.kitchen_status='cancelled' then coalesce(i.kitchen_updated_at,i.cancel_reviewed_at,i.cancel_requested_at)
   when i.counter_status='cancelled' then coalesce(i.cancel_reviewed_at,i.cancel_requested_at,i.kitchen_updated_at) end,
  'cancel_reason',case when i.counter_status='cancelled' or i.kitchen_status='cancelled' then i.cancel_reason end)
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
