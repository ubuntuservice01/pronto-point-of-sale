-- Phase 04. Public table links identify a table; only a scoped counter decision
-- authorizes one browser. Existing tables, tabs and closing/payment flows remain
-- authoritative. No order, sale or stock mutation is exposed to guests here.
create unique index restaurant_tables_guest_scope
 on pronto_private.restaurant_tables(business_id,branch_id,id);
create unique index restaurant_tabs_guest_scope
 on pronto_private.restaurant_tabs(business_id,branch_id,table_id,id);

create table pronto_private.restaurant_table_qr (
 table_id uuid primary key,
 business_id uuid not null,
 branch_id uuid not null,
 slug uuid not null unique default gen_random_uuid(),
 active boolean not null default true,
 revision integer not null default 1 check(revision>0),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 updated_by uuid not null references auth.users(id),
 unique(business_id,branch_id,table_id),
 foreign key(business_id,branch_id,table_id)
  references pronto_private.restaurant_tables(business_id,branch_id,id)
);
create table pronto_private.restaurant_guest_sessions (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 branch_id uuid not null,
 table_id uuid not null,
 qr_slug uuid not null,
 tab_id uuid,
 token_hash bytea not null check(octet_length(token_hash)=32),
 credential_rotated boolean not null default false,
 reference text not null check(reference ~ '^[A-F0-9]{8}$'),
 device text not null default '' check(length(device)<=80),
 status text not null default 'pending'
  check(status in ('pending','authorized','rejected','blocked','expired','revoked','closed')),
 revision integer not null default 1 check(revision>0),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '5 minutes',
 decided_at timestamptz,
 decided_by uuid references auth.users(id),
 reason text not null default '' check(length(reason)<=180),
 last_decision text,
 last_decision_revision integer,
 unique(qr_slug,token_hash),
 unique(business_id,branch_id,reference),
 foreign key(business_id,branch_id,table_id)
  references pronto_private.restaurant_table_qr(business_id,branch_id,table_id),
 foreign key(business_id,branch_id,table_id,tab_id)
  references pronto_private.restaurant_tabs(business_id,branch_id,table_id,id),
 check(status<>'authorized' or (tab_id is not null and decided_by is not null)),
 check(expires_at>created_at)
);
create index restaurant_guests_queue
 on pronto_private.restaurant_guest_sessions(business_id,branch_id,status,created_at);
create index restaurant_guests_table_rate
 on pronto_private.restaurant_guest_sessions(table_id,created_at desc);
create index restaurant_guests_tab
 on pronto_private.restaurant_guest_sessions(tab_id) where tab_id is not null;
create index restaurant_guests_decider
 on pronto_private.restaurant_guest_sessions(decided_by) where decided_by is not null;
create index restaurant_qr_actor on pronto_private.restaurant_table_qr(updated_by);
alter table pronto_private.restaurant_table_qr enable row level security;
alter table pronto_private.restaurant_guest_sessions enable row level security;
revoke all on pronto_private.restaurant_table_qr,pronto_private.restaurant_guest_sessions from public,anon,authenticated;

create function pronto_private.restaurant_counter_role(p_business uuid,p_branch uuid)
returns text language plpgsql stable security definer set search_path='' as $$
declare v_role text;
begin
 if auth.uid() is null then raise exception 'restaurant_access_denied' using errcode='42501'; end if;
 v_role:=pronto_private.restaurant_role(p_business,p_branch);
 if v_role not in ('owner','manager','cashier') or not exists(
  select 1 from public.pronto_businesses where id=p_business and business_type='restaurant'
 ) then raise exception 'restaurant_access_denied' using errcode='42501'; end if;
 return v_role;
end $$;
revoke all on function pronto_private.restaurant_counter_role(uuid,uuid) from public,anon,authenticated;

-- PostgREST supplies request.method. SQL maintenance/tests may omit it, but an
-- HTTP GET/HEAD must never create a request or perform a counter mutation.
create function pronto_private.restaurant_guest_require_post()
returns void language plpgsql security invoker set search_path='' as $$
begin
 if coalesce(nullif(current_setting('request.method',true),''),'POST')<>'POST' then
  raise exception 'restaurant_post_required' using errcode='22023';
 end if;
end $$;
revoke all on function pronto_private.restaurant_guest_require_post() from public,anon,authenticated;

-- Only non-secret, caller-authorized fields leave the private schema.
create function pronto_private.restaurant_guest_state(p_session pronto_private.restaurant_guest_sessions)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('id',p_session.id,'reference',p_session.reference,
  'status',case
   when p_session.status not in ('pending','authorized') then p_session.status
   when not exists(select 1 from pronto_private.restaurant_table_qr q
    where q.table_id=p_session.table_id and q.slug=p_session.qr_slug and q.active) then 'revoked'
   when p_session.tab_id is not null and not exists(select 1 from pronto_private.restaurant_tabs t
    where t.id=p_session.tab_id and t.state='open') then 'closed'
   when p_session.expires_at<=now() then 'expired'
   else p_session.status end,
  'expires_at',p_session.expires_at,'credential_rotated',p_session.credential_rotated,
  'can_claim',p_session.status='authorized' and not p_session.credential_rotated
   and p_session.expires_at>now()
   and pronto_private.restaurant_premium_state(p_session.business_id,p_session.branch_id)='active'
   and exists(select 1 from pronto_private.restaurant_table_qr q where q.table_id=p_session.table_id
    and q.slug=p_session.qr_slug and q.active)
   and exists(select 1 from pronto_private.restaurant_tabs t where t.id=p_session.tab_id
    and t.state='open' and t.bill_requested_at is null),
  'digital_enabled',p_session.status='authorized' and p_session.credential_rotated
   and p_session.expires_at>now()
   and pronto_private.restaurant_premium_state(p_session.business_id,p_session.branch_id)='active'
   and exists(select 1 from pronto_private.restaurant_table_qr q where q.table_id=p_session.table_id
    and q.slug=p_session.qr_slug and q.active)
   and exists(select 1 from pronto_private.restaurant_tabs t where t.id=p_session.tab_id
    and t.state='open' and t.bill_requested_at is null))
$$;
revoke all on function pronto_private.restaurant_guest_state(pronto_private.restaurant_guest_sessions) from public,anon,authenticated;

create function public.pronto_restaurant_table_qr(p_business uuid,p_branch uuid,p_action text,
 p_table uuid default null,p_revision integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_role text; v_q pronto_private.restaurant_table_qr%rowtype; v_changed integer;
begin
 v_role:=pronto_private.restaurant_counter_role(p_business,p_branch);
 if coalesce(p_action,'') not in ('list','ensure','disable','enable','rotate') then
  raise exception 'restaurant_qr_invalid' using errcode='22023'; end if;
 if p_table is not null and not exists(select 1 from pronto_private.restaurant_tables
  where id=p_table and business_id=p_business and branch_id=p_branch) then
  raise exception 'restaurant_access_denied' using errcode='42501'; end if;
 if p_action<>'list' then
  perform pronto_private.restaurant_guest_require_post();
  if v_role not in ('owner','manager') then raise exception 'restaurant_access_denied' using errcode='42501'; end if;
  if p_action<>'disable' then perform pronto_private.require_restaurant_premium(p_business,p_branch); end if;
  -- Serializes batch generation and the per-branch request-rate check.
  perform pg_advisory_xact_lock(hashtextextended('restaurant-qr:'||p_branch::text,0));
  if p_action='ensure' then
   insert into pronto_private.restaurant_table_qr(table_id,business_id,branch_id,updated_by)
   select id,business_id,branch_id,auth.uid() from pronto_private.restaurant_tables
    where business_id=p_business and branch_id=p_branch and (p_table is null or id=p_table)
   on conflict(table_id) do nothing;
   get diagnostics v_changed=row_count;
  else
   if p_table is null then raise exception 'restaurant_qr_invalid' using errcode='22023'; end if;
   select * into v_q from pronto_private.restaurant_table_qr where table_id=p_table for update;
   if not found then raise exception 'restaurant_qr_missing' using errcode='22023'; end if;
   if v_q.revision is distinct from p_revision then raise exception 'restaurant_qr_changed' using errcode='40001'; end if;
   update pronto_private.restaurant_table_qr set active=case p_action when 'disable' then false when 'enable' then true else active end,
    slug=case when p_action='rotate' then gen_random_uuid() else slug end,
    revision=revision+1,updated_at=now(),updated_by=auth.uid() where table_id=p_table;
   if p_action in ('disable','rotate') then
    update pronto_private.restaurant_guest_sessions set status='revoked',revision=revision+1,
     decided_at=now(),decided_by=auth.uid(),reason='QR desactivado ou substituído',last_decision='qr_revoked'
    where table_id=p_table and status in ('pending','authorized');
   end if;
   v_changed:=1;
  end if;
  if v_changed>0 then
   insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(p_business,auth.uid(),'restaurant.qr_'||p_action,
    jsonb_build_object('branch_id',p_branch,'table_id',p_table,'changed',v_changed));
  end if;
 end if;
 return jsonb_build_object('business_name',(select name from public.pronto_businesses where id=p_business),
  'branch_name',(select name from public.pronto_branches where id=p_branch),
  'premium_active',pronto_private.restaurant_premium_state(p_business,p_branch)='active',
  'tables',coalesce((select jsonb_agg(jsonb_build_object('table_id',t.id,'table_name',t.name,
    'slug',q.slug,'active',coalesce(q.active,false),'revision',coalesce(q.revision,0)) order by t.name,t.id)
   from pronto_private.restaurant_tables t left join pronto_private.restaurant_table_qr q on q.table_id=t.id
   where t.business_id=p_business and t.branch_id=p_branch),'[]'::jsonb));
end $$;
revoke all on function public.pronto_restaurant_table_qr(uuid,uuid,text,uuid,integer) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_table_qr(uuid,uuid,text,uuid,integer) to authenticated;

-- Deliberately anonymous capability endpoint. No IDs, occupancy, tabs, people,
-- pending requests or unpublished draft content are included in this read.
create function public.pronto_public_restaurant_table(p_slug uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('table_name',t.name,'business_name',b.name,
  'available',pronto_private.restaurant_premium_state(q.business_id,q.branch_id)='active',
  'menu',public.pronto_public_restaurant_menu(d.public_slug))
 from pronto_private.restaurant_table_qr q
 join pronto_private.restaurant_tables t on t.id=q.table_id
 join public.pronto_businesses b on b.id=q.business_id and b.status='active' and b.business_type='restaurant'
 join public.pronto_branches f on f.id=q.branch_id and f.business_id=q.business_id and f.active
 left join pronto_private.restaurant_menu_drafts d on d.business_id=q.business_id and d.branch_id=q.branch_id
 where q.slug=p_slug and q.active
$$;
revoke all on function public.pronto_public_restaurant_table(uuid) from public,anon,authenticated;
grant execute on function public.pronto_public_restaurant_table(uuid) to anon,authenticated;

create function public.pronto_restaurant_guest(p_slug uuid,p_secret text,p_action text,
 p_new_secret text default null,p_device text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_q pronto_private.restaurant_table_qr%rowtype;
 v_s pronto_private.restaurant_guest_sessions%rowtype;
 v_hash bytea; v_new_hash bytea; v_tab uuid; v_ref text; v_state jsonb;
begin
 perform pronto_private.restaurant_guest_require_post();
 if coalesce(p_secret,'') !~ '^[a-f0-9]{64}$' or
  coalesce(p_action,'') not in ('request','status','claim','leave') or
  length(coalesce(p_device,''))>80 then raise exception 'restaurant_guest_invalid' using errcode='22023'; end if;
 v_hash:=extensions.digest(p_secret,'sha256');
 if p_action='claim' then
  if coalesce(p_new_secret,'') !~ '^[a-f0-9]{64}$' or p_new_secret=p_secret then
   raise exception 'restaurant_guest_invalid' using errcode='22023'; end if;
  v_new_hash:=extensions.digest(p_new_secret,'sha256');
 end if;
 -- Read only recovery is intentionally available when Premium has expired.
 if p_action='status' then
  select * into v_s from pronto_private.restaurant_guest_sessions where qr_slug=p_slug and token_hash=v_hash;
  if not found then return null; end if;
  return pronto_private.restaurant_guest_state(v_s);
 end if;
 select * into v_q from pronto_private.restaurant_table_qr where slug=p_slug;
 if not found then return null; end if;
 if p_action='request' then
  perform pg_advisory_xact_lock(hashtextextended('restaurant-qr:'||v_q.branch_id::text,0));
 end if;
 -- Lock order: QR, existing tab (if needed), session. Tab-close trigger never
 -- locks a QR, so a simultaneous payment cannot deadlock with approval.
 select * into v_q from pronto_private.restaurant_table_qr where slug=p_slug for update;
 if not found then return null; end if;
 if p_action='request' then
  select * into v_s from pronto_private.restaurant_guest_sessions where qr_slug=p_slug and token_hash=v_hash;
  if found then return pronto_private.restaurant_guest_state(v_s); end if;
  if not v_q.active then return null; end if;
  perform pronto_private.require_restaurant_premium(v_q.business_id,v_q.branch_id);
  -- No client supplied IP/header is trusted as a rate-limit identity. Limits
  -- remain effective when an attacker changes token, browser label or headers.
  if (select count(*) from pronto_private.restaurant_guest_sessions where table_id=v_q.table_id
       and status='pending' and expires_at>now())>=12
   or (select count(*) from pronto_private.restaurant_guest_sessions where table_id=v_q.table_id
       and created_at>now()-interval '1 hour')>=60
   or (select count(*) from pronto_private.restaurant_guest_sessions where business_id=v_q.business_id
       and branch_id=v_q.branch_id and created_at>now()-interval '1 hour')>=300
   or (select count(*) from pronto_private.restaurant_guest_sessions where business_id=v_q.business_id
       and branch_id=v_q.branch_id and status in ('pending','authorized') and expires_at>now())>=500 then
   raise exception 'restaurant_guest_rate_limited' using errcode='P0001'; end if;
  select id into v_tab from pronto_private.restaurant_tabs
   where table_id=v_q.table_id and state='open' for update;
  loop
   v_ref:=upper(substr(encode(extensions.gen_random_bytes(8),'hex'),1,8));
   exit when not exists(select 1 from pronto_private.restaurant_guest_sessions
    where business_id=v_q.business_id and branch_id=v_q.branch_id and reference=v_ref);
  end loop;
  insert into pronto_private.restaurant_guest_sessions(business_id,branch_id,table_id,qr_slug,tab_id,token_hash,reference,device)
   values(v_q.business_id,v_q.branch_id,v_q.table_id,v_q.slug,v_tab,v_hash,v_ref,
    regexp_replace(btrim(coalesce(p_device,'')),'[[:cntrl:]]','','g')) returning * into v_s;
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(v_q.business_id,null,'restaurant.access_requested',jsonb_build_object('branch_id',v_q.branch_id,
    'table_id',v_q.table_id,'session_id',v_s.id));
  return pronto_private.restaurant_guest_state(v_s);
 end if;
 select * into v_s from pronto_private.restaurant_guest_sessions where qr_slug=p_slug
  and (token_hash=v_hash or (p_action='claim' and credential_rotated and token_hash=v_new_hash)) for update;
 if not found then return null; end if;
 v_state:=pronto_private.restaurant_guest_state(v_s);
 if p_action='leave' then
  if v_state->>'status' in ('pending','authorized') then
   update pronto_private.restaurant_guest_sessions set status='revoked',revision=revision+1,
    decided_at=now(),reason='Sessão terminada pelo cliente',last_decision='leave' where id=v_s.id returning * into v_s;
   insert into public.pronto_audit_events(business_id,actor_id,event,payload)
    values(v_s.business_id,null,'restaurant.access_left',jsonb_build_object('branch_id',v_s.branch_id,'session_id',v_s.id));
  end if;
  return pronto_private.restaurant_guest_state(v_s);
 end if;
 if v_state->>'status'<>'authorized' then return v_state; end if;
 perform pronto_private.require_restaurant_premium(v_s.business_id,v_s.branch_id);
 if not v_s.credential_rotated then
  if v_state->>'can_claim'<>'true' then return v_state; end if;
  update pronto_private.restaurant_guest_sessions set token_hash=v_new_hash,credential_rotated=true,
   revision=revision+1 where id=v_s.id returning * into v_s;
 elsif v_s.token_hash<>v_new_hash then
  raise exception 'restaurant_guest_already_claimed' using errcode='40001';
 end if;
 return pronto_private.restaurant_guest_state(v_s);
end $$;
revoke all on function public.pronto_restaurant_guest(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_guest(uuid,text,text,text,text) to anon,authenticated;

create function pronto_private.restaurant_guest_staff_state(p_session pronto_private.restaurant_guest_sessions)
returns jsonb language sql stable security invoker set search_path='' as $$
 select pronto_private.restaurant_guest_state(p_session)||jsonb_build_object('table_id',p_session.table_id,
  'table_name',(select name from pronto_private.restaurant_tables where id=p_session.table_id),
  'table_occupied',exists(select 1 from pronto_private.restaurant_tabs where table_id=p_session.table_id and state='open'),
  'tab_id',p_session.tab_id,'created_at',p_session.created_at,'device',p_session.device,
  'revision',p_session.revision,'reason',p_session.reason)
$$;
revoke all on function pronto_private.restaurant_guest_staff_state(pronto_private.restaurant_guest_sessions) from public,anon,authenticated;

create function public.pronto_restaurant_guest_queue(p_business uuid,p_branch uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform pronto_private.restaurant_counter_role(p_business,p_branch);
 return jsonb_build_object('premium_active',pronto_private.restaurant_premium_state(p_business,p_branch)='active',
  'pending_count',(select count(*) from pronto_private.restaurant_guest_sessions s
   where s.business_id=p_business and s.branch_id=p_branch
    and s.status='pending' and s.expires_at>now()
    and pronto_private.restaurant_guest_state(s)->>'status'='pending'),
  'sessions',coalesce((select jsonb_agg(pronto_private.restaurant_guest_staff_state(s) order by s.created_at,s.id)
   from pronto_private.restaurant_guest_sessions s where s.business_id=p_business and s.branch_id=p_branch
    and s.status in ('pending','authorized') and s.expires_at>now()
    and pronto_private.restaurant_guest_state(s)->>'status' in ('pending','authorized')),'[]'::jsonb));
end $$;
revoke all on function public.pronto_restaurant_guest_queue(uuid,uuid) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_guest_queue(uuid,uuid) to authenticated;

create function public.pronto_restaurant_guest_decide(p_business uuid,p_branch uuid,p_session uuid,
 p_action text,p_revision integer,p_confirmed boolean default false,p_reason text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_s pronto_private.restaurant_guest_sessions%rowtype; v_q pronto_private.restaurant_table_qr%rowtype;
 v_tab pronto_private.restaurant_tabs%rowtype; v_result jsonb; v_target text; v_reason text:=btrim(coalesce(p_reason,''));
begin
 perform pronto_private.restaurant_guest_require_post();
 perform pronto_private.restaurant_counter_role(p_business,p_branch);
 if coalesce(p_action,'') not in ('approve','reject','block','revoke') or length(v_reason)>180 then
  raise exception 'restaurant_guest_invalid' using errcode='22023'; end if;
 if p_action<>'approve' and length(v_reason)<3 then
  raise exception 'restaurant_guest_reason_required' using errcode='22023'; end if;
 select * into v_s from pronto_private.restaurant_guest_sessions where id=p_session and business_id=p_business and branch_id=p_branch;
 if not found then raise exception 'restaurant_access_denied' using errcode='42501'; end if;
 select * into v_q from pronto_private.restaurant_table_qr where table_id=v_s.table_id for update;
 -- Existing tab lock comes before the session lock, matching the closing path.
 select * into v_tab from pronto_private.restaurant_tabs where table_id=v_s.table_id and state='open' for update;
 -- Do not lock the session before creating/reusing the tab: a conventional
 -- opener may win the unique index while its closing trigger needs this row.
 select * into v_s from pronto_private.restaurant_guest_sessions where id=p_session;
 v_target:=case p_action when 'approve' then 'authorized' when 'reject' then 'rejected' when 'block' then 'blocked' else 'revoked' end;
 if v_s.last_decision=p_action and v_s.last_decision_revision=p_revision and v_s.decided_by=auth.uid()
  and v_s.reason=v_reason and (p_action<>'approve' or p_confirmed is true) then
  return pronto_private.restaurant_guest_staff_state(v_s);
 end if;
 if v_s.revision is distinct from p_revision then raise exception 'restaurant_guest_changed' using errcode='40001'; end if;
 if pronto_private.restaurant_guest_state(v_s)->>'status' not in ('pending','authorized') then
  raise exception 'restaurant_guest_closed' using errcode='22023'; end if;
 if p_action='approve' then
  if p_confirmed is not true then raise exception 'restaurant_presence_required' using errcode='22023'; end if;
  perform pronto_private.require_restaurant_premium(p_business,p_branch);
  if v_s.status<>'pending' or not v_q.active or v_s.qr_slug<>v_q.slug then
   raise exception 'restaurant_guest_closed' using errcode='22023'; end if;
  if v_tab.id is null then
   begin
    v_result:=public.pronto_restaurant_action('tab_open',jsonb_build_object('business_id',p_business,
     'branch_id',p_branch,'table_id',v_s.table_id,'operation_id',gen_random_uuid()));
    select * into v_tab from pronto_private.restaurant_tabs where id=(v_result->>'id')::uuid;
   exception when unique_violation then
    -- A conventional tab_open may race this approval. Reuse its winning tab.
    select * into v_tab from pronto_private.restaurant_tabs where table_id=v_s.table_id and state='open' for update;
    if v_tab.id is null then raise; end if;
   end;
  end if;
  if v_tab.business_id<>p_business or v_tab.branch_id<>p_branch or v_tab.bill_requested_at is not null then
   raise exception 'restaurant_bill_pending' using errcode='22023'; end if;
 elsif p_action='reject' and v_s.status<>'pending' then
  raise exception 'restaurant_guest_invalid' using errcode='22023';
 end if;
 select * into v_s from pronto_private.restaurant_guest_sessions where id=p_session for update;
 if v_s.revision is distinct from p_revision then raise exception 'restaurant_guest_changed' using errcode='40001'; end if;
 if pronto_private.restaurant_guest_state(v_s)->>'status' not in ('pending','authorized') then
  raise exception 'restaurant_guest_closed' using errcode='22023'; end if;
 if p_action='approve' then
  -- Pending devices belong to this occupancy, never automatically authorized.
  update pronto_private.restaurant_guest_sessions set tab_id=v_tab.id
   where table_id=v_s.table_id and status='pending' and tab_id is null;
 end if;
 update pronto_private.restaurant_guest_sessions set status=v_target,revision=revision+1,
  tab_id=case when p_action='approve' then v_tab.id else tab_id end,
  expires_at=case when p_action='approve' then now()+interval '4 hours' else expires_at end,
  decided_at=now(),decided_by=auth.uid(),reason=v_reason,
  last_decision=p_action,last_decision_revision=p_revision
  where id=p_session returning * into v_s;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
  values(p_business,auth.uid(),'restaurant.access_'||p_action,jsonb_build_object('branch_id',p_branch,
   'table_id',v_s.table_id,'session_id',p_session,'tab_id',v_s.tab_id,'reason',v_reason));
 return pronto_private.restaurant_guest_staff_state(v_s);
end $$;
revoke all on function public.pronto_restaurant_guest_decide(uuid,uuid,uuid,text,integer,boolean,text) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_guest_decide(uuid,uuid,uuid,text,integer,boolean,text) to authenticated;

create function pronto_private.restaurant_guest_tab_closed()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_count integer;
begin
 if old.state='open' and new.state<>'open' then
  update pronto_private.restaurant_guest_sessions set status='closed',revision=revision+1,
   decided_at=now(),decided_by=auth.uid(),reason='Atendimento encerrado',last_decision='tab_closed'
   where business_id=new.business_id and branch_id=new.branch_id and table_id=new.table_id
    and status in ('pending','authorized') and (tab_id=new.id or tab_id is null);
  get diagnostics v_count=row_count;
  if v_count>0 then
   insert into public.pronto_audit_events(business_id,actor_id,event,payload)
    values(new.business_id,auth.uid(),'restaurant.access_occupancy_closed',
     jsonb_build_object('branch_id',new.branch_id,'table_id',new.table_id,'tab_id',new.id,'sessions',v_count));
  end if;
 end if;
 return new;
end $$;
revoke all on function pronto_private.restaurant_guest_tab_closed() from public,anon,authenticated;
create trigger restaurant_guest_close after update of state on pronto_private.restaurant_tabs
 for each row execute function pronto_private.restaurant_guest_tab_closed();

comment on table pronto_private.restaurant_guest_sessions is
 'One capability per browser. SHA-256 secrets only; 5 minute requests, 4 hour authorization, rotated on claim. No direct API access. Counter decisions and tab closure are audited.';
comment on function public.pronto_restaurant_guest(uuid,text,text,text,text) is
 'Intentional anonymous capability RPC. POST-only, scoped hash proof, bounded request rate and presence authorization. No account or order data.';
