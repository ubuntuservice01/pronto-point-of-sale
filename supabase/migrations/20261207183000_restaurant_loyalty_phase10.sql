-- Pronto Restaurante Premium, Fase 10: loyalty foundations.
-- Additive and disabled by default. No historical backfill, wallet, payment or fiscal changes.
create table pronto_private.loyalty_programs (
 business_id uuid primary key references public.pronto_businesses(id),
 enabled boolean not null default false,
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id)
);
create table pronto_private.loyalty_members (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.pronto_businesses(id),
 phone_normalized text not null,
 display_name text not null,
 verified_at timestamptz not null,
 verified_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 unique(business_id,phone_normalized),
 unique(business_id,id),
 constraint loyalty_phone check (phone_normalized ~ '^\+[1-9][0-9]{7,14}$')
);
create table pronto_private.loyalty_verified_sessions (
 session_id uuid primary key references pronto_private.restaurant_guest_sessions(id),
 business_id uuid not null,
 member_id uuid not null,
 verified_by uuid not null references auth.users(id),
 verified_at timestamptz not null default now(),
 foreign key(business_id,member_id) references pronto_private.loyalty_members(business_id,id)
);
create table pronto_private.loyalty_rule_versions (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.pronto_businesses(id),
 branch_id uuid references public.pronto_branches(id),
 rule_key uuid not null,
 version integer not null check(version>=1),
 enabled boolean not null default true,
 kind text not null check(kind in ('visit','frequency')),
 min_spend_cents bigint not null check(min_spend_cents>0),
 visits_required integer not null check(visits_required between 1 and 100),
 window_days integer not null check(window_days between 1 and 365),
 points integer not null check(points between 1 and 100000),
 priority integer not null default 0,
 starts_at timestamptz not null default now(),
 ends_at timestamptz,
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 unique(business_id,rule_key,version),
 constraint loyalty_branch_scope foreign key(business_id,branch_id) references public.pronto_branches(business_id,id),
 constraint loyalty_rule_dates check(ends_at is null or ends_at>starts_at),
 constraint loyalty_rule_visits check((kind='visit' and visits_required=1) or (kind='frequency' and visits_required>=2))
);

create table pronto_private.loyalty_visits (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 branch_id uuid not null,
 member_id uuid not null,
 tab_id uuid not null unique references pronto_private.restaurant_tabs(id),
 sale_id uuid not null unique references public.pronto_sales(id),
 paid_at timestamptz not null,
 eligible_cents bigint not null check(eligible_cents>=0),
 created_at timestamptz not null default now(),
 foreign key(business_id,member_id) references pronto_private.loyalty_members(business_id,id),
 foreign key(business_id,branch_id) references public.pronto_branches(business_id,id),
 unique(business_id,id)
);
create index loyalty_visits_member_paid on pronto_private.loyalty_visits(business_id,member_id,paid_at,id);
create table pronto_private.loyalty_ledger (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 member_id uuid not null,
 kind text not null check(kind in ('grant','refund_reversal')),
 points_delta integer not null check(points_delta<>0),
 rule_version_id uuid references pronto_private.loyalty_rule_versions(id),
 completed_visit_id uuid references pronto_private.loyalty_visits(id),
 source_visits uuid[] not null default '{}'::uuid[],
 reverses_id uuid unique references pronto_private.loyalty_ledger(id),
 actor_id uuid references auth.users(id),
 created_at timestamptz not null default now(),
 foreign key(business_id,member_id) references pronto_private.loyalty_members(business_id,id),
 unique(business_id,member_id,kind,rule_version_id,completed_visit_id),
 constraint loyalty_grant_shape check((kind='grant' and points_delta>0 and reverses_id is null and rule_version_id is not null and completed_visit_id is not null)
  or (kind='refund_reversal' and points_delta<0 and reverses_id is not null))
);
create index loyalty_ledger_member on pronto_private.loyalty_ledger(business_id,member_id,created_at,id);
create table pronto_private.loyalty_rewards (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.pronto_businesses(id),
 branch_id uuid references public.pronto_branches(id),
 name text not null check(length(btrim(name)) between 3 and 120),
 description text not null default '',
 kind text not null check(kind in ('fixed_discount','percent_discount','free_product','benefit')),
 points_cost integer not null check(points_cost>0),
 discount_cents bigint check(discount_cents>=0),
 discount_bps integer check(discount_bps between 0 and 10000),
 product_id uuid,
 foreign key(business_id,product_id) references public.pronto_products(business_id,id),
 enabled boolean not null default false,
 starts_at timestamptz not null default now(),
 ends_at timestamptz,
 created_at timestamptz not null default now(),
 foreign key(business_id,branch_id) references public.pronto_branches(business_id,id),
 constraint loyalty_reward_dates check(ends_at is null or ends_at>starts_at)
);
create table pronto_private.loyalty_redemptions (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 member_id uuid not null,
 reward_id uuid not null references pronto_private.loyalty_rewards(id),
 tab_id uuid not null references pronto_private.restaurant_tabs(id),
 request_key uuid not null,
 status text not null default 'reserved' check(status in ('reserved','consumed','released','reversed')),
 expires_at timestamptz not null,
 points_cost integer not null check(points_cost>0),
 created_at timestamptz not null default now(),
 unique(business_id,request_key),
 foreign key(business_id,member_id) references pronto_private.loyalty_members(business_id,id)
);
create table pronto_private.loyalty_consents (
 id uuid primary key default gen_random_uuid(),
 event_seq bigint generated always as identity unique,
 business_id uuid not null,
 member_id uuid not null,
 purpose text not null check(purpose in ('marketing','birthday')),
 granted_at timestamptz not null default now(),
 revoked_at timestamptz,
 notice_version text not null,
 foreign key(business_id,member_id) references pronto_private.loyalty_members(business_id,id)
);
create index loyalty_consents_member on pronto_private.loyalty_consents(business_id,member_id,purpose,granted_at);
-- No data API access to the private ledger, rules or contact information.
do $lockdown$ declare t text; begin
 foreach t in array array['loyalty_programs','loyalty_members','loyalty_verified_sessions','loyalty_rule_versions','loyalty_visits','loyalty_ledger','loyalty_rewards','loyalty_redemptions','loyalty_consents'] loop
  execute format('alter table pronto_private.%I enable row level security',t);
  execute format('revoke all on pronto_private.%I from public, anon, authenticated',t);
 end loop;
end $lockdown$;
-- Never silently change or delete a previously posted points movement.
create function pronto_private.loyalty_immutable() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'loyalty_ledger_immutable' using errcode='42501'; end $$;
create trigger loyalty_immutable before update or delete on pronto_private.loyalty_ledger
 for each row execute function pronto_private.loyalty_immutable();
create trigger loyalty_rule_immutable before update or delete on pronto_private.loyalty_rule_versions
 for each row execute function pronto_private.loyalty_immutable();
revoke all on function pronto_private.loyalty_immutable() from public,anon,authenticated;
-- One and only one distinct verified member may own a paid shared-table visit.
-- This avoids silently crediting a random participant in a shared comanda.
create function pronto_private.loyalty_after_payment() returns trigger
language plpgsql security definer set search_path='' as $$
declare member uuid; unique_members integer; rule_row pronto_private.loyalty_rule_versions%rowtype;
 visit_id uuid; window_start timestamptz; qualifying uuid[]; last_completion timestamptz;
begin
 if new.state<>'paid' or old.state='paid' or new.sale_id is null
  or new.table_id is null then return new; end if;
 if pronto_private.restaurant_premium_state(new.business_id,new.branch_id)<>'active' then return new; end if;
 if not exists(select 1 from pronto_private.loyalty_programs p where p.business_id=new.business_id and p.enabled) then return new; end if;
 select count(distinct v.member_id),min(v.member_id::text)::uuid into unique_members,member
 from pronto_private.loyalty_verified_sessions v
 join pronto_private.restaurant_guest_sessions s on s.id=v.session_id
 where s.business_id=new.business_id and s.branch_id=new.branch_id and s.tab_id=new.id
  and v.business_id=new.business_id and v.verified_at<=new.closed_at;
 if unique_members<>1 then return new; end if;
 -- Serialise all grants and reversals for this member.
 perform 1 from pronto_private.loyalty_members m where m.business_id=new.business_id and m.id=member for update;
 insert into pronto_private.loyalty_visits(business_id,branch_id,member_id,tab_id,sale_id,paid_at,eligible_cents)
 select new.business_id,new.branch_id,member,new.id,s.id,new.closed_at,greatest(0,s.total_cents)
 from public.pronto_sales s where s.id=new.sale_id and s.business_id=new.business_id
  and s.branch_id=new.branch_id and s.status='completed'
 on conflict(tab_id) do nothing returning id into visit_id;
 if visit_id is null then return new; end if;
 -- The highest-priority active version is applied; further campaigns are exclusive by default.
 select r.* into rule_row from pronto_private.loyalty_rule_versions r
 where r.business_id=new.business_id and r.enabled
  and (r.branch_id is null or r.branch_id=new.branch_id)
  and r.starts_at<=new.closed_at and (r.ends_at is null or r.ends_at>new.closed_at)
  and r.min_spend_cents<= (select eligible_cents from pronto_private.loyalty_visits where id=visit_id)
  and not exists (select 1 from pronto_private.loyalty_rule_versions newer
   where newer.business_id=r.business_id and newer.rule_key=r.rule_key and newer.version>r.version)
 order by r.priority desc,r.created_at,r.id limit 1;
 if not found then return new; end if;
 select max(v.paid_at) into last_completion from pronto_private.loyalty_ledger l
 join pronto_private.loyalty_visits v on v.id=l.completed_visit_id
 where l.business_id=new.business_id and l.member_id=member and l.kind='grant'
  and l.rule_version_id=rule_row.id;
 window_start:=greatest(coalesce(last_completion,'-infinity'::timestamptz),
  new.closed_at-make_interval(days=>rule_row.window_days));
 select array_agg(id order by paid_at,id) into qualifying from (
  select v.id,v.paid_at from pronto_private.loyalty_visits v
  where v.business_id=new.business_id and v.member_id=member and v.branch_id=new.branch_id
   and (v.paid_at>window_start or v.id=visit_id) and v.paid_at<=new.closed_at
   and v.eligible_cents>=rule_row.min_spend_cents
   and (rule_row.kind<>'visit' or v.id=visit_id)
  order by v.paid_at desc,v.id desc limit rule_row.visits_required
 ) v;
 if coalesce(cardinality(qualifying),0)<rule_row.visits_required then return new; end if;
 -- A cycle must begin within its campaign window, not merely have enough rows.
 if (select max(v.paid_at)-min(v.paid_at) from pronto_private.loyalty_visits v
     where v.id=any(qualifying))>make_interval(days=>rule_row.window_days) then return new; end if;
 insert into pronto_private.loyalty_ledger(business_id,member_id,kind,points_delta,rule_version_id,completed_visit_id,source_visits)
 values(new.business_id,member,'grant',rule_row.points,rule_row.id,visit_id,qualifying)
 on conflict(business_id,member_id,kind,rule_version_id,completed_visit_id) do nothing;
 return new;
exception when others then
 -- Fidelity benefits must not cause a successfully authorised sale to fail.
 -- Roll back the failed benefit's subtransaction and flag manual reconciliation.
 begin
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(new.business_id,null,'restaurant.loyalty_grant_pending_review',
    jsonb_build_object('branch_id',new.branch_id,'tab_id',new.id,'error_code',sqlstate));
 exception when others then null;
 end;
 return new;
end $$;
create trigger loyalty_after_paid_visit after update of state on pronto_private.restaurant_tabs
 for each row when(new.state='paid' and old.state is distinct from new.state)
 execute function pronto_private.loyalty_after_payment();
revoke all on function pronto_private.loyalty_after_payment() from public,anon,authenticated;
-- Refunds can make an earlier challenge visit ineligible. Reverse the relevant
-- grant once; keep the immutable evidence even if a customer already used points.
create function pronto_private.loyalty_after_refund() returns trigger
language plpgsql security definer set search_path='' as $$
declare v pronto_private.loyalty_visits%rowtype; credit pronto_private.loyalty_ledger%rowtype;
begin
 select * into v from pronto_private.loyalty_visits
 where business_id=new.business_id and sale_id=new.sale_id;
 if not found then return new; end if;
 perform 1 from pronto_private.loyalty_members where business_id=v.business_id and id=v.member_id for update;
 select * into v from pronto_private.loyalty_visits where id=v.id for update;
 update pronto_private.loyalty_visits set eligible_cents=greatest(0,
  (select s.total_cents-coalesce(sum(h.amount_cents),0)
   from public.pronto_sales s left join public.pronto_return_headers h
    on h.sale_id=s.id and h.business_id=s.business_id
   where s.id=v.sale_id group by s.id,s.total_cents))
 where id=v.id returning * into v;
 for credit in
  select l.* from pronto_private.loyalty_ledger l
  join pronto_private.loyalty_rule_versions r on r.id=l.rule_version_id
  where l.business_id=v.business_id and l.member_id=v.member_id and l.kind='grant'
   and v.id=any(l.source_visits) and v.eligible_cents<r.min_spend_cents
   and not exists(select 1 from pronto_private.loyalty_ledger x where x.reverses_id=l.id)
 loop
  insert into pronto_private.loyalty_ledger(business_id,member_id,kind,points_delta,rule_version_id,completed_visit_id,reverses_id,source_visits)
   values(credit.business_id,credit.member_id,'refund_reversal',-credit.points_delta,
    credit.rule_version_id,credit.completed_visit_id,credit.id,credit.source_visits)
   on conflict do nothing;
 end loop;
 return new;
exception when others then
 -- An optional loyalty journal must never block a legitimate refund.
 begin
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(new.business_id,null,'restaurant.loyalty_refund_pending_review',
    jsonb_build_object('return_id',new.id,'sale_id',new.sale_id,'error_code',sqlstate));
 exception when others then null;
 end;
 return new;
end $$;
create trigger loyalty_refund_reconcile after insert on public.pronto_return_headers
 for each row execute function pronto_private.loyalty_after_refund();
revoke all on function pronto_private.loyalty_after_refund() from public,anon,authenticated;
-- Cashier verifies in-person by an already authorised session reference. No OTP
-- or WhatsApp provider is presumed; unverified self-reported contacts gain no points.
create function public.pronto_restaurant_loyalty(p_business uuid,p_branch uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); role_name text; member uuid; sess pronto_private.restaurant_guest_sessions%rowtype;
 profile pronto_private.restaurant_guest_profiles%rowtype; program pronto_private.loyalty_programs%rowtype;
 existing_rule uuid; next_version integer; new_rule pronto_private.loyalty_rule_versions%rowtype;
 previous_rule pronto_private.loyalty_rule_versions%rowtype; expected_version integer;
begin
 perform pronto_private.restaurant_guest_require_post();
 role_name:=pronto_private.restaurant_role(p_business,p_branch);
 if coalesce(role_name,'') not in ('owner','manager','cashier') or
  (select business_type from public.pronto_businesses where id=p_business)<>'restaurant'
  then raise exception 'loyalty_access_denied' using errcode='42501'; end if;
 if jsonb_typeof(p_data) is distinct from 'object' or pg_column_size(p_data)>4096
  or p_action not in ('snapshot','configure','rule','verify','pause','reward_create','reward_toggle') then
  raise exception 'loyalty_invalid' using errcode='22023'; end if;
 if p_action='snapshot' then
  return jsonb_build_object(
   'enabled',coalesce((select enabled from pronto_private.loyalty_programs where business_id=p_business),false),
   'rules',coalesce((select jsonb_agg(jsonb_build_object('id',id,'rule_key',rule_key,'version',version,
    'kind',kind,'points',points,'min_spend_cents',min_spend_cents,'visits_required',visits_required,
    'window_days',window_days,'priority',priority,'enabled',enabled) order by priority desc)
    from pronto_private.loyalty_rule_versions r where business_id=p_business
     and (branch_id is null or branch_id=p_branch) and not exists
     (select 1 from pronto_private.loyalty_rule_versions newer where newer.rule_key=r.rule_key
      and newer.business_id=r.business_id and newer.version>r.version)),'[]'::jsonb),
   'total_members',(select count(*) from pronto_private.loyalty_members where business_id=p_business),
   'total_visits',(select count(*) from pronto_private.loyalty_visits where business_id=p_business and branch_id=p_branch),
   'points_issued',coalesce((select sum(points_delta) from pronto_private.loyalty_ledger where business_id=p_business),0),
   'rewards',coalesce((select jsonb_agg(jsonb_build_object(
     'id',r.id,'name',r.name,'description',r.description,'points_cost',r.points_cost,
     'kind',r.kind,'enabled',r.enabled,'branch_id',r.branch_id,
     'starts_at',r.starts_at,'ends_at',r.ends_at)
     order by r.name,r.id)
     from pronto_private.loyalty_rewards r
     where r.business_id=p_business and r.branch_id=p_branch),'[]'::jsonb));
 end if;
 if p_action='verify' then
  if pronto_private.restaurant_premium_state(p_business,p_branch)<>'active'
   or not exists(select 1 from pronto_private.loyalty_programs
    where business_id=p_business and enabled)
   or p_data->'present' is distinct from 'true'::jsonb
   or p_data-array['session_id','present']<>'{}'::jsonb then
   raise exception 'loyalty_presence_required' using errcode='42501'; end if;
  select * into sess from pronto_private.restaurant_guest_sessions
    where id=(p_data->>'session_id')::uuid and business_id=p_business and branch_id=p_branch
     and status='authorized' and credential_rotated and expires_at>now() for update;
  if not found or not exists(select 1 from pronto_private.restaurant_tabs t
    where t.id=sess.tab_id and t.state='open') then
   raise exception 'loyalty_session_invalid' using errcode='42501'; end if;
  select * into profile from pronto_private.restaurant_guest_profiles where session_id=sess.id;
  if not found or profile.phone !~ '^\+[1-9][0-9]{7,14}$' then
   raise exception 'loyalty_identity_required' using errcode='22023'; end if;
  insert into pronto_private.loyalty_members(business_id,phone_normalized,display_name,verified_at,verified_by)
   values(p_business,profile.phone,profile.name,now(),actor)
   on conflict(business_id,phone_normalized) do update set verified_at=excluded.verified_at,verified_by=excluded.verified_by
   returning id into member;
  if exists(select 1 from pronto_private.loyalty_verified_sessions v
    join pronto_private.restaurant_guest_sessions s on s.id=v.session_id
    where s.tab_id=sess.tab_id and s.business_id=p_business and v.member_id<>member) then
   raise exception 'loyalty_shared_visit_requires_review' using errcode='22023'; end if;
  insert into pronto_private.loyalty_verified_sessions(session_id,business_id,member_id,verified_by)
   values(sess.id,p_business,member,actor)
   on conflict(session_id) do nothing;
  if not exists(select 1 from pronto_private.loyalty_verified_sessions
    where session_id=sess.id and member_id=member and business_id=p_business)
   then raise exception 'loyalty_identity_conflict' using errcode='22023'; end if;
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(p_business,actor,'restaurant.loyalty_verified',jsonb_build_object('branch_id',p_branch,'session_id',sess.id));
  return jsonb_build_object('verified',true,'member_id',member);
 end if;
 if coalesce(role_name,'') not in ('owner','manager') then raise exception 'loyalty_admin_only' using errcode='42501'; end if;
 if p_action='configure' then
  if jsonb_typeof(p_data->'enabled')<>'boolean' then raise exception 'loyalty_invalid' using errcode='22023'; end if;
  insert into pronto_private.loyalty_programs(business_id,enabled,updated_by)
   values(p_business,(p_data->>'enabled')::boolean,actor)
  on conflict(business_id) do update set enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=now();
 elsif p_action='reward_create' then
  -- Financial rewards are not offered until fiscal checkout integration is verified.
  if (p_data->>'name') is null or length(btrim(p_data->>'name')) not between 3 and 120
   or (p_data->>'points_cost') is null or
    coalesce(p_data->>'points_cost','') !~ '^[1-9][0-9]{0,6}
  if (p_data->>'rule_key') is null
   or coalesce(p_data->>'expected_version','') !~ '^[1-9][0-9]{0,8}$'
   or p_data-array['rule_key','expected_version']<>'{}'::jsonb then
    raise exception 'loyalty_rule_invalid' using errcode='22023'; end if;
  existing_rule:=(p_data->>'rule_key')::uuid;
  expected_version:=(p_data->>'expected_version')::integer;
  perform pg_advisory_xact_lock(hashtextextended(p_business::text||existing_rule::text,0));
  select * into previous_rule from pronto_private.loyalty_rule_versions
   where business_id=p_business and branch_id=p_branch and rule_key=existing_rule
   order by version desc limit 1;
  if not found or previous_rule.version<>expected_version then
   raise exception 'loyalty_rule_changed' using errcode='40001'; end if;
  if not previous_rule.enabled then
   raise exception 'loyalty_rule_already_paused' using errcode='22023'; end if;
  next_version:=previous_rule.version+1;
  insert into pronto_private.loyalty_rule_versions
   (business_id,branch_id,rule_key,version,enabled,kind,min_spend_cents,visits_required,
    window_days,points,priority,starts_at,ends_at,created_by)
  values(p_business,p_branch,existing_rule,next_version,false,previous_rule.kind,
   previous_rule.min_spend_cents,previous_rule.visits_required,previous_rule.window_days,
   previous_rule.points,previous_rule.priority,now(),null,actor);
 elsif p_action='rule' then
  if (p_data->>'kind') not in ('visit','frequency')
   or (p_data->>'points')::integer not between 1 and 100000
   or (p_data->>'min_spend_cents')::bigint<1
   or (p_data->>'visits_required')::integer not between 1 and 100
   or (p_data->>'window_days')::integer not between 1 and 365 then
   raise exception 'loyalty_invalid_rule' using errcode='22023'; end if;
  existing_rule:=coalesce((p_data->>'rule_key')::uuid,gen_random_uuid());
  perform pg_advisory_xact_lock(hashtextextended(p_business::text||existing_rule::text,0));
  select coalesce(max(version),0)+1 into next_version from pronto_private.loyalty_rule_versions
   where business_id=p_business and rule_key=existing_rule;
  insert into pronto_private.loyalty_rule_versions
   (business_id,branch_id,rule_key,version,kind,min_spend_cents,visits_required,window_days,points,priority,created_by)
  values(p_business,p_branch,existing_rule,next_version,p_data->>'kind',
   (p_data->>'min_spend_cents')::bigint,(p_data->>'visits_required')::integer,
   (p_data->>'window_days')::integer,(p_data->>'points')::integer,
   coalesce((p_data->>'priority')::integer,0),actor) returning * into new_rule;
  if (new_rule.kind='visit' and new_rule.visits_required<>1) or
   (new_rule.kind='frequency' and new_rule.visits_required<2) then
    raise exception 'loyalty_invalid_rule' using errcode='22023'; end if;
 end if;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(p_business,actor,'restaurant.loyalty_'||p_action,
  jsonb_build_object('branch_id',p_branch,'record_id',existing_rule,'version',next_version));
 return jsonb_build_object('ok',true,'rule_key',existing_rule,'version',next_version);
end $$;
revoke all on function public.pronto_restaurant_loyalty(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_loyalty(uuid,uuid,text,jsonb) to authenticated;


-- The QR alone is public and never authorises points. This capability accepts
-- ONLY the rotated secret of a live session whose identity was checked by staff.
create function public.pronto_restaurant_guest_loyalty(
 p_slug uuid,p_secret text,p_action text default 'snapshot',p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s pronto_private.restaurant_guest_sessions%rowtype; member uuid; v_enabled boolean;
 v_available bigint; v_reserved bigint; v_marketing boolean; v_consent pronto_private.loyalty_consents%rowtype;
 v_history jsonb; v_rewards jsonb; v_want boolean;
begin
 perform pronto_private.restaurant_guest_require_post();
 if coalesce(p_secret,'') !~ '^[a-f0-9]{64}$'
  or p_action not in ('snapshot','consent') or jsonb_typeof(p_data) is distinct from 'object'
  or pg_column_size(p_data)>512 then raise exception 'loyalty_invalid' using errcode='22023'; end if;
 if p_action='snapshot' and p_data<>'{}'::jsonb then
  raise exception 'loyalty_invalid' using errcode='22023'; end if;
 select gs.* into s from pronto_private.restaurant_guest_sessions gs
 where gs.qr_slug=p_slug and gs.token_hash=extensions.digest(p_secret,'sha256')
  and gs.credential_rotated and gs.expires_at>now()
  and (gs.status='authorized'
   or (gs.status='closed' and gs.last_decision='tab_closed' and
    exists(select 1 from pronto_private.restaurant_tabs t
     join public.pronto_sales a on a.id=t.sale_id and a.business_id=t.business_id
      and a.branch_id=t.branch_id
     where t.id=gs.tab_id and t.business_id=gs.business_id and t.branch_id=gs.branch_id
      and t.state='paid' and t.closed_at>now()-interval '30 minutes')));
 if not found then raise exception 'loyalty_session_unavailable' using errcode='42501'; end if;
 if not exists(select 1 from pronto_private.restaurant_table_qr q
   where q.slug=p_slug and q.table_id=s.table_id and q.business_id=s.business_id
    and q.branch_id=s.branch_id and q.active)
  or pronto_private.restaurant_premium_state(s.business_id,s.branch_id)<>'active'
  or not exists(select 1 from pronto_private.restaurant_tabs t
   where t.id=s.tab_id and t.business_id=s.business_id and t.branch_id=s.branch_id
    and (t.state='open' or (s.status='closed' and t.state='paid'
     and t.closed_at>now()-interval '30 minutes'))) then
   raise exception 'loyalty_session_unavailable' using errcode='42501'; end if;
 select coalesce(p.enabled,false) into v_enabled
 from pronto_private.loyalty_programs p where p.business_id=s.business_id;
 if not coalesce(v_enabled,false) then
  return jsonb_build_object('enabled',false,'verified',false); end if;
 select m.member_id into member from pronto_private.loyalty_verified_sessions m
 where m.session_id=s.id and m.business_id=s.business_id;
 if member is null then
  return jsonb_build_object('enabled',true,'verified',false); end if;
 if p_action='consent' then
  if s.status<>'authorized' then
   raise exception 'loyalty_session_closed' using errcode='42501'; end if;
  if (p_data ? 'marketing') is not true or jsonb_typeof(p_data->'marketing')<>'boolean'
   or p_data-array['marketing'] <> '{}'::jsonb then
   raise exception 'loyalty_invalid' using errcode='22023'; end if;
  v_want:=(p_data->>'marketing')::boolean;
  perform 1 from pronto_private.loyalty_members
    where business_id=s.business_id and id=member for update;
  select * into v_consent from pronto_private.loyalty_consents
   where business_id=s.business_id and member_id=member and purpose='marketing'
   order by event_seq desc limit 1;
  if coalesce(v_consent.revoked_at is null and v_consent.id is not null,false)<>v_want then
   insert into pronto_private.loyalty_consents
     (business_id,member_id,purpose,notice_version,revoked_at)
   values(s.business_id,member,'marketing','pronto-rewards-2026-12',
     case when v_want then null else now() end);
  end if;
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(s.business_id,null,'restaurant.loyalty_marketing_consent',
    jsonb_build_object('session_id',s.id,'enabled',v_want));
 end if;
 select (id is not null and revoked_at is null) into v_marketing
 from pronto_private.loyalty_consents
 where business_id=s.business_id and member_id=member and purpose='marketing'
 order by event_seq desc limit 1;
 select coalesce(sum(points_delta),0) into v_available
 from pronto_private.loyalty_ledger where business_id=s.business_id and member_id=member;
 select coalesce(sum(points_cost),0) into v_reserved
 from pronto_private.loyalty_redemptions
 where business_id=s.business_id and member_id=member
  and status='reserved' and expires_at>now();
 select coalesce(jsonb_agg(jsonb_build_object(
  'kind',x.kind,'points',x.points_delta,'at',x.created_at) order by x.created_at desc,x.id desc),'[]'::jsonb)
 into v_history from (
  select l.id,l.kind,l.points_delta,l.created_at from pronto_private.loyalty_ledger l
  where l.business_id=s.business_id and l.member_id=member
  order by l.created_at desc,l.id desc limit 20
 ) x;
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,
  'description',r.description,'points_cost',r.points_cost,'kind',r.kind)
  order by r.points_cost,r.id),'[]'::jsonb)
 into v_rewards from pronto_private.loyalty_rewards r
 where r.business_id=s.business_id and r.enabled
  and (r.branch_id is null or r.branch_id=s.branch_id)
  and r.starts_at<=now() and (r.ends_at is null or r.ends_at>now());
 return jsonb_build_object('enabled',true,'verified',true,
  'points',greatest(v_available-v_reserved,0),'points_debt',greatest(-v_available,0),
  'reserved',v_reserved,'marketing_consent',coalesce(v_marketing,false),
  'history',v_history,'rewards',v_rewards,'generated_at',now());
end $$;
revoke all on function public.pronto_restaurant_guest_loyalty(uuid,text,text,jsonb)
 from public,anon,authenticated;
grant execute on function public.pronto_restaurant_guest_loyalty(uuid,text,text,jsonb)
 to anon,authenticated;

   or coalesce(p_data->>'description','') !~ '^[^\\x00]*
  if (p_data->>'rule_key') is null
   or coalesce(p_data->>'expected_version','') !~ '^[1-9][0-9]{0,8}$'
   or p_data-array['rule_key','expected_version']<>'{}'::jsonb then
    raise exception 'loyalty_rule_invalid' using errcode='22023'; end if;
  existing_rule:=(p_data->>'rule_key')::uuid;
  expected_version:=(p_data->>'expected_version')::integer;
  perform pg_advisory_xact_lock(hashtextextended(p_business::text||existing_rule::text,0));
  select * into previous_rule from pronto_private.loyalty_rule_versions
   where business_id=p_business and branch_id=p_branch and rule_key=existing_rule
   order by version desc limit 1;
  if not found or previous_rule.version<>expected_version then
   raise exception 'loyalty_rule_changed' using errcode='40001'; end if;
  if not previous_rule.enabled then
   raise exception 'loyalty_rule_already_paused' using errcode='22023'; end if;
  next_version:=previous_rule.version+1;
  insert into pronto_private.loyalty_rule_versions
   (business_id,branch_id,rule_key,version,enabled,kind,min_spend_cents,visits_required,
    window_days,points,priority,starts_at,ends_at,created_by)
  values(p_business,p_branch,existing_rule,next_version,false,previous_rule.kind,
   previous_rule.min_spend_cents,previous_rule.visits_required,previous_rule.window_days,
   previous_rule.points,previous_rule.priority,now(),null,actor);
 elsif p_action='rule' then
  if (p_data->>'kind') not in ('visit','frequency')
   or (p_data->>'points')::integer not between 1 and 100000
   or (p_data->>'min_spend_cents')::bigint<1
   or (p_data->>'visits_required')::integer not between 1 and 100
   or (p_data->>'window_days')::integer not between 1 and 365 then
   raise exception 'loyalty_invalid_rule' using errcode='22023'; end if;
  existing_rule:=coalesce((p_data->>'rule_key')::uuid,gen_random_uuid());
  perform pg_advisory_xact_lock(hashtextextended(p_business::text||existing_rule::text,0));
  select coalesce(max(version),0)+1 into next_version from pronto_private.loyalty_rule_versions
   where business_id=p_business and rule_key=existing_rule;
  insert into pronto_private.loyalty_rule_versions
   (business_id,branch_id,rule_key,version,kind,min_spend_cents,visits_required,window_days,points,priority,created_by)
  values(p_business,p_branch,existing_rule,next_version,p_data->>'kind',
   (p_data->>'min_spend_cents')::bigint,(p_data->>'visits_required')::integer,
   (p_data->>'window_days')::integer,(p_data->>'points')::integer,
   coalesce((p_data->>'priority')::integer,0),actor) returning * into new_rule;
  if (new_rule.kind='visit' and new_rule.visits_required<>1) or
   (new_rule.kind='frequency' and new_rule.visits_required<2) then
    raise exception 'loyalty_invalid_rule' using errcode='22023'; end if;
 end if;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(p_business,actor,'restaurant.loyalty_'||p_action,
  jsonb_build_object('branch_id',p_branch,'rule_key',existing_rule,'version',next_version));
 return jsonb_build_object('ok',true,'rule_key',existing_rule,'version',next_version);
end $$;
revoke all on function public.pronto_restaurant_loyalty(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_loyalty(uuid,uuid,text,jsonb) to authenticated;


-- The QR alone is public and never authorises points. This capability accepts
-- ONLY the rotated secret of a live session whose identity was checked by staff.
create function public.pronto_restaurant_guest_loyalty(
 p_slug uuid,p_secret text,p_action text default 'snapshot',p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s pronto_private.restaurant_guest_sessions%rowtype; member uuid; v_enabled boolean;
 v_available bigint; v_reserved bigint; v_marketing boolean; v_consent pronto_private.loyalty_consents%rowtype;
 v_history jsonb; v_rewards jsonb; v_want boolean;
begin
 perform pronto_private.restaurant_guest_require_post();
 if coalesce(p_secret,'') !~ '^[a-f0-9]{64}$'
  or p_action not in ('snapshot','consent') or jsonb_typeof(p_data) is distinct from 'object'
  or pg_column_size(p_data)>512 then raise exception 'loyalty_invalid' using errcode='22023'; end if;
 if p_action='snapshot' and p_data<>'{}'::jsonb then
  raise exception 'loyalty_invalid' using errcode='22023'; end if;
 select gs.* into s from pronto_private.restaurant_guest_sessions gs
 where gs.qr_slug=p_slug and gs.token_hash=extensions.digest(p_secret,'sha256')
  and gs.credential_rotated and gs.expires_at>now()
  and (gs.status='authorized'
   or (gs.status='closed' and gs.last_decision='tab_closed' and
    exists(select 1 from pronto_private.restaurant_tabs t
     join public.pronto_sales a on a.id=t.sale_id and a.business_id=t.business_id
      and a.branch_id=t.branch_id
     where t.id=gs.tab_id and t.business_id=gs.business_id and t.branch_id=gs.branch_id
      and t.state='paid' and t.closed_at>now()-interval '30 minutes')));
 if not found then raise exception 'loyalty_session_unavailable' using errcode='42501'; end if;
 if not exists(select 1 from pronto_private.restaurant_table_qr q
   where q.slug=p_slug and q.table_id=s.table_id and q.business_id=s.business_id
    and q.branch_id=s.branch_id and q.active)
  or pronto_private.restaurant_premium_state(s.business_id,s.branch_id)<>'active'
  or not exists(select 1 from pronto_private.restaurant_tabs t
   where t.id=s.tab_id and t.business_id=s.business_id and t.branch_id=s.branch_id
    and (t.state='open' or (s.status='closed' and t.state='paid'
     and t.closed_at>now()-interval '30 minutes'))) then
   raise exception 'loyalty_session_unavailable' using errcode='42501'; end if;
 select coalesce(p.enabled,false) into v_enabled
 from pronto_private.loyalty_programs p where p.business_id=s.business_id;
 if not coalesce(v_enabled,false) then
  return jsonb_build_object('enabled',false,'verified',false); end if;
 select m.member_id into member from pronto_private.loyalty_verified_sessions m
 where m.session_id=s.id and m.business_id=s.business_id;
 if member is null then
  return jsonb_build_object('enabled',true,'verified',false); end if;
 if p_action='consent' then
  if s.status<>'authorized' then
   raise exception 'loyalty_session_closed' using errcode='42501'; end if;
  if (p_data ? 'marketing') is not true or jsonb_typeof(p_data->'marketing')<>'boolean'
   or p_data-array['marketing'] <> '{}'::jsonb then
   raise exception 'loyalty_invalid' using errcode='22023'; end if;
  v_want:=(p_data->>'marketing')::boolean;
  perform 1 from pronto_private.loyalty_members
    where business_id=s.business_id and id=member for update;
  select * into v_consent from pronto_private.loyalty_consents
   where business_id=s.business_id and member_id=member and purpose='marketing'
   order by event_seq desc limit 1;
  if coalesce(v_consent.revoked_at is null and v_consent.id is not null,false)<>v_want then
   insert into pronto_private.loyalty_consents
     (business_id,member_id,purpose,notice_version,revoked_at)
   values(s.business_id,member,'marketing','pronto-rewards-2026-12',
     case when v_want then null else now() end);
  end if;
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(s.business_id,null,'restaurant.loyalty_marketing_consent',
    jsonb_build_object('session_id',s.id,'enabled',v_want));
 end if;
 select (id is not null and revoked_at is null) into v_marketing
 from pronto_private.loyalty_consents
 where business_id=s.business_id and member_id=member and purpose='marketing'
 order by event_seq desc limit 1;
 select coalesce(sum(points_delta),0) into v_available
 from pronto_private.loyalty_ledger where business_id=s.business_id and member_id=member;
 select coalesce(sum(points_cost),0) into v_reserved
 from pronto_private.loyalty_redemptions
 where business_id=s.business_id and member_id=member
  and status='reserved' and expires_at>now();
 select coalesce(jsonb_agg(jsonb_build_object(
  'kind',x.kind,'points',x.points_delta,'at',x.created_at) order by x.created_at desc,x.id desc),'[]'::jsonb)
 into v_history from (
  select l.id,l.kind,l.points_delta,l.created_at from pronto_private.loyalty_ledger l
  where l.business_id=s.business_id and l.member_id=member
  order by l.created_at desc,l.id desc limit 20
 ) x;
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,
  'description',r.description,'points_cost',r.points_cost,'kind',r.kind)
  order by r.points_cost,r.id),'[]'::jsonb)
 into v_rewards from pronto_private.loyalty_rewards r
 where r.business_id=s.business_id and r.enabled
  and (r.branch_id is null or r.branch_id=s.branch_id)
  and r.starts_at<=now() and (r.ends_at is null or r.ends_at>now());
 return jsonb_build_object('enabled',true,'verified',true,
  'points',greatest(v_available-v_reserved,0),'points_debt',greatest(-v_available,0),
  'reserved',v_reserved,'marketing_consent',coalesce(v_marketing,false),
  'history',v_history,'rewards',v_rewards,'generated_at',now());
end $$;
revoke all on function public.pronto_restaurant_guest_loyalty(uuid,text,text,jsonb)
 from public,anon,authenticated;
grant execute on function public.pronto_restaurant_guest_loyalty(uuid,text,text,jsonb)
 to anon,authenticated;

   or length(coalesce(p_data->>'description',''))>1000
   or p_data-array['name','description','points_cost']<>'{}'::jsonb then
    raise exception 'loyalty_invalid_reward' using errcode='22023'; end if;
  insert into pronto_private.loyalty_rewards
   (business_id,branch_id,name,description,kind,points_cost,enabled)
  values(p_business,p_branch,btrim(p_data->>'name'),coalesce(p_data->>'description',''),
   'benefit',(p_data->>'points_cost')::integer,false)
  returning id into existing_rule;
 elsif p_action='reward_toggle' then
  if coalesce(p_data->>'reward_id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}
  if (p_data->>'rule_key') is null
   or coalesce(p_data->>'expected_version','') !~ '^[1-9][0-9]{0,8}$'
   or p_data-array['rule_key','expected_version']<>'{}'::jsonb then
    raise exception 'loyalty_rule_invalid' using errcode='22023'; end if;
  existing_rule:=(p_data->>'rule_key')::uuid;
  expected_version:=(p_data->>'expected_version')::integer;
  perform pg_advisory_xact_lock(hashtextextended(p_business::text||existing_rule::text,0));
  select * into previous_rule from pronto_private.loyalty_rule_versions
   where business_id=p_business and branch_id=p_branch and rule_key=existing_rule
   order by version desc limit 1;
  if not found or previous_rule.version<>expected_version then
   raise exception 'loyalty_rule_changed' using errcode='40001'; end if;
  if not previous_rule.enabled then
   raise exception 'loyalty_rule_already_paused' using errcode='22023'; end if;
  next_version:=previous_rule.version+1;
  insert into pronto_private.loyalty_rule_versions
   (business_id,branch_id,rule_key,version,enabled,kind,min_spend_cents,visits_required,
    window_days,points,priority,starts_at,ends_at,created_by)
  values(p_business,p_branch,existing_rule,next_version,false,previous_rule.kind,
   previous_rule.min_spend_cents,previous_rule.visits_required,previous_rule.window_days,
   previous_rule.points,previous_rule.priority,now(),null,actor);
 elsif p_action='rule' then
  if (p_data->>'kind') not in ('visit','frequency')
   or (p_data->>'points')::integer not between 1 and 100000
   or (p_data->>'min_spend_cents')::bigint<1
   or (p_data->>'visits_required')::integer not between 1 and 100
   or (p_data->>'window_days')::integer not between 1 and 365 then
   raise exception 'loyalty_invalid_rule' using errcode='22023'; end if;
  existing_rule:=coalesce((p_data->>'rule_key')::uuid,gen_random_uuid());
  perform pg_advisory_xact_lock(hashtextextended(p_business::text||existing_rule::text,0));
  select coalesce(max(version),0)+1 into next_version from pronto_private.loyalty_rule_versions
   where business_id=p_business and rule_key=existing_rule;
  insert into pronto_private.loyalty_rule_versions
   (business_id,branch_id,rule_key,version,kind,min_spend_cents,visits_required,window_days,points,priority,created_by)
  values(p_business,p_branch,existing_rule,next_version,p_data->>'kind',
   (p_data->>'min_spend_cents')::bigint,(p_data->>'visits_required')::integer,
   (p_data->>'window_days')::integer,(p_data->>'points')::integer,
   coalesce((p_data->>'priority')::integer,0),actor) returning * into new_rule;
  if (new_rule.kind='visit' and new_rule.visits_required<>1) or
   (new_rule.kind='frequency' and new_rule.visits_required<2) then
    raise exception 'loyalty_invalid_rule' using errcode='22023'; end if;
 end if;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(p_business,actor,'restaurant.loyalty_'||p_action,
  jsonb_build_object('branch_id',p_branch,'rule_key',existing_rule,'version',next_version));
 return jsonb_build_object('ok',true,'rule_key',existing_rule,'version',next_version);
end $$;
revoke all on function public.pronto_restaurant_loyalty(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_loyalty(uuid,uuid,text,jsonb) to authenticated;


-- The QR alone is public and never authorises points. This capability accepts
-- ONLY the rotated secret of a live session whose identity was checked by staff.
create function public.pronto_restaurant_guest_loyalty(
 p_slug uuid,p_secret text,p_action text default 'snapshot',p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s pronto_private.restaurant_guest_sessions%rowtype; member uuid; v_enabled boolean;
 v_available bigint; v_reserved bigint; v_marketing boolean; v_consent pronto_private.loyalty_consents%rowtype;
 v_history jsonb; v_rewards jsonb; v_want boolean;
begin
 perform pronto_private.restaurant_guest_require_post();
 if coalesce(p_secret,'') !~ '^[a-f0-9]{64}$'
  or p_action not in ('snapshot','consent') or jsonb_typeof(p_data) is distinct from 'object'
  or pg_column_size(p_data)>512 then raise exception 'loyalty_invalid' using errcode='22023'; end if;
 if p_action='snapshot' and p_data<>'{}'::jsonb then
  raise exception 'loyalty_invalid' using errcode='22023'; end if;
 select gs.* into s from pronto_private.restaurant_guest_sessions gs
 where gs.qr_slug=p_slug and gs.token_hash=extensions.digest(p_secret,'sha256')
  and gs.credential_rotated and gs.expires_at>now()
  and (gs.status='authorized'
   or (gs.status='closed' and gs.last_decision='tab_closed' and
    exists(select 1 from pronto_private.restaurant_tabs t
     join public.pronto_sales a on a.id=t.sale_id and a.business_id=t.business_id
      and a.branch_id=t.branch_id
     where t.id=gs.tab_id and t.business_id=gs.business_id and t.branch_id=gs.branch_id
      and t.state='paid' and t.closed_at>now()-interval '30 minutes')));
 if not found then raise exception 'loyalty_session_unavailable' using errcode='42501'; end if;
 if not exists(select 1 from pronto_private.restaurant_table_qr q
   where q.slug=p_slug and q.table_id=s.table_id and q.business_id=s.business_id
    and q.branch_id=s.branch_id and q.active)
  or pronto_private.restaurant_premium_state(s.business_id,s.branch_id)<>'active'
  or not exists(select 1 from pronto_private.restaurant_tabs t
   where t.id=s.tab_id and t.business_id=s.business_id and t.branch_id=s.branch_id
    and (t.state='open' or (s.status='closed' and t.state='paid'
     and t.closed_at>now()-interval '30 minutes'))) then
   raise exception 'loyalty_session_unavailable' using errcode='42501'; end if;
 select coalesce(p.enabled,false) into v_enabled
 from pronto_private.loyalty_programs p where p.business_id=s.business_id;
 if not coalesce(v_enabled,false) then
  return jsonb_build_object('enabled',false,'verified',false); end if;
 select m.member_id into member from pronto_private.loyalty_verified_sessions m
 where m.session_id=s.id and m.business_id=s.business_id;
 if member is null then
  return jsonb_build_object('enabled',true,'verified',false); end if;
 if p_action='consent' then
  if s.status<>'authorized' then
   raise exception 'loyalty_session_closed' using errcode='42501'; end if;
  if (p_data ? 'marketing') is not true or jsonb_typeof(p_data->'marketing')<>'boolean'
   or p_data-array['marketing'] <> '{}'::jsonb then
   raise exception 'loyalty_invalid' using errcode='22023'; end if;
  v_want:=(p_data->>'marketing')::boolean;
  perform 1 from pronto_private.loyalty_members
    where business_id=s.business_id and id=member for update;
  select * into v_consent from pronto_private.loyalty_consents
   where business_id=s.business_id and member_id=member and purpose='marketing'
   order by event_seq desc limit 1;
  if coalesce(v_consent.revoked_at is null and v_consent.id is not null,false)<>v_want then
   insert into pronto_private.loyalty_consents
     (business_id,member_id,purpose,notice_version,revoked_at)
   values(s.business_id,member,'marketing','pronto-rewards-2026-12',
     case when v_want then null else now() end);
  end if;
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(s.business_id,null,'restaurant.loyalty_marketing_consent',
    jsonb_build_object('session_id',s.id,'enabled',v_want));
 end if;
 select (id is not null and revoked_at is null) into v_marketing
 from pronto_private.loyalty_consents
 where business_id=s.business_id and member_id=member and purpose='marketing'
 order by event_seq desc limit 1;
 select coalesce(sum(points_delta),0) into v_available
 from pronto_private.loyalty_ledger where business_id=s.business_id and member_id=member;
 select coalesce(sum(points_cost),0) into v_reserved
 from pronto_private.loyalty_redemptions
 where business_id=s.business_id and member_id=member
  and status='reserved' and expires_at>now();
 select coalesce(jsonb_agg(jsonb_build_object(
  'kind',x.kind,'points',x.points_delta,'at',x.created_at) order by x.created_at desc,x.id desc),'[]'::jsonb)
 into v_history from (
  select l.id,l.kind,l.points_delta,l.created_at from pronto_private.loyalty_ledger l
  where l.business_id=s.business_id and l.member_id=member
  order by l.created_at desc,l.id desc limit 20
 ) x;
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,
  'description',r.description,'points_cost',r.points_cost,'kind',r.kind)
  order by r.points_cost,r.id),'[]'::jsonb)
 into v_rewards from pronto_private.loyalty_rewards r
 where r.business_id=s.business_id and r.enabled
  and (r.branch_id is null or r.branch_id=s.branch_id)
  and r.starts_at<=now() and (r.ends_at is null or r.ends_at>now());
 return jsonb_build_object('enabled',true,'verified',true,
  'points',greatest(v_available-v_reserved,0),'points_debt',greatest(-v_available,0),
  'reserved',v_reserved,'marketing_consent',coalesce(v_marketing,false),
  'history',v_history,'rewards',v_rewards,'generated_at',now());
end $$;
revoke all on function public.pronto_restaurant_guest_loyalty(uuid,text,text,jsonb)
 from public,anon,authenticated;
grant execute on function public.pronto_restaurant_guest_loyalty(uuid,text,text,jsonb)
 to anon,authenticated;

   or jsonb_typeof(p_data->'enabled')<>'boolean'
   or p_data-array['reward_id','enabled']<>'{}'::jsonb then
    raise exception 'loyalty_invalid_reward' using errcode='22023'; end if;
  update pronto_private.loyalty_rewards r
   set enabled=(p_data->>'enabled')::boolean
   where r.id=(p_data->>'reward_id')::uuid and r.business_id=p_business
    and r.branch_id=p_branch and r.kind='benefit'
  returning id into existing_rule;
  if existing_rule is null then
    raise exception 'loyalty_reward_not_found' using errcode='42501'; end if;
 elsif p_action='pause' then
  if (p_data->>'rule_key') is null
   or coalesce(p_data->>'expected_version','') !~ '^[1-9][0-9]{0,8}$'
   or p_data-array['rule_key','expected_version']<>'{}'::jsonb then
    raise exception 'loyalty_rule_invalid' using errcode='22023'; end if;
  existing_rule:=(p_data->>'rule_key')::uuid;
  expected_version:=(p_data->>'expected_version')::integer;
  perform pg_advisory_xact_lock(hashtextextended(p_business::text||existing_rule::text,0));
  select * into previous_rule from pronto_private.loyalty_rule_versions
   where business_id=p_business and branch_id=p_branch and rule_key=existing_rule
   order by version desc limit 1;
  if not found or previous_rule.version<>expected_version then
   raise exception 'loyalty_rule_changed' using errcode='40001'; end if;
  if not previous_rule.enabled then
   raise exception 'loyalty_rule_already_paused' using errcode='22023'; end if;
  next_version:=previous_rule.version+1;
  insert into pronto_private.loyalty_rule_versions
   (business_id,branch_id,rule_key,version,enabled,kind,min_spend_cents,visits_required,
    window_days,points,priority,starts_at,ends_at,created_by)
  values(p_business,p_branch,existing_rule,next_version,false,previous_rule.kind,
   previous_rule.min_spend_cents,previous_rule.visits_required,previous_rule.window_days,
   previous_rule.points,previous_rule.priority,now(),null,actor);
 elsif p_action='rule' then
  if (p_data->>'kind') not in ('visit','frequency')
   or (p_data->>'points')::integer not between 1 and 100000
   or (p_data->>'min_spend_cents')::bigint<1
   or (p_data->>'visits_required')::integer not between 1 and 100
   or (p_data->>'window_days')::integer not between 1 and 365 then
   raise exception 'loyalty_invalid_rule' using errcode='22023'; end if;
  existing_rule:=coalesce((p_data->>'rule_key')::uuid,gen_random_uuid());
  perform pg_advisory_xact_lock(hashtextextended(p_business::text||existing_rule::text,0));
  select coalesce(max(version),0)+1 into next_version from pronto_private.loyalty_rule_versions
   where business_id=p_business and rule_key=existing_rule;
  insert into pronto_private.loyalty_rule_versions
   (business_id,branch_id,rule_key,version,kind,min_spend_cents,visits_required,window_days,points,priority,created_by)
  values(p_business,p_branch,existing_rule,next_version,p_data->>'kind',
   (p_data->>'min_spend_cents')::bigint,(p_data->>'visits_required')::integer,
   (p_data->>'window_days')::integer,(p_data->>'points')::integer,
   coalesce((p_data->>'priority')::integer,0),actor) returning * into new_rule;
  if (new_rule.kind='visit' and new_rule.visits_required<>1) or
   (new_rule.kind='frequency' and new_rule.visits_required<2) then
    raise exception 'loyalty_invalid_rule' using errcode='22023'; end if;
 end if;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(p_business,actor,'restaurant.loyalty_'||p_action,
  jsonb_build_object('branch_id',p_branch,'rule_key',existing_rule,'version',next_version));
 return jsonb_build_object('ok',true,'rule_key',existing_rule,'version',next_version);
end $$;
revoke all on function public.pronto_restaurant_loyalty(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_loyalty(uuid,uuid,text,jsonb) to authenticated;


-- The QR alone is public and never authorises points. This capability accepts
-- ONLY the rotated secret of a live session whose identity was checked by staff.
create function public.pronto_restaurant_guest_loyalty(
 p_slug uuid,p_secret text,p_action text default 'snapshot',p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s pronto_private.restaurant_guest_sessions%rowtype; member uuid; v_enabled boolean;
 v_available bigint; v_reserved bigint; v_marketing boolean; v_consent pronto_private.loyalty_consents%rowtype;
 v_history jsonb; v_rewards jsonb; v_want boolean;
begin
 perform pronto_private.restaurant_guest_require_post();
 if coalesce(p_secret,'') !~ '^[a-f0-9]{64}$'
  or p_action not in ('snapshot','consent') or jsonb_typeof(p_data) is distinct from 'object'
  or pg_column_size(p_data)>512 then raise exception 'loyalty_invalid' using errcode='22023'; end if;
 if p_action='snapshot' and p_data<>'{}'::jsonb then
  raise exception 'loyalty_invalid' using errcode='22023'; end if;
 select gs.* into s from pronto_private.restaurant_guest_sessions gs
 where gs.qr_slug=p_slug and gs.token_hash=extensions.digest(p_secret,'sha256')
  and gs.credential_rotated and gs.expires_at>now()
  and (gs.status='authorized'
   or (gs.status='closed' and gs.last_decision='tab_closed' and
    exists(select 1 from pronto_private.restaurant_tabs t
     join public.pronto_sales a on a.id=t.sale_id and a.business_id=t.business_id
      and a.branch_id=t.branch_id
     where t.id=gs.tab_id and t.business_id=gs.business_id and t.branch_id=gs.branch_id
      and t.state='paid' and t.closed_at>now()-interval '30 minutes')));
 if not found then raise exception 'loyalty_session_unavailable' using errcode='42501'; end if;
 if not exists(select 1 from pronto_private.restaurant_table_qr q
   where q.slug=p_slug and q.table_id=s.table_id and q.business_id=s.business_id
    and q.branch_id=s.branch_id and q.active)
  or pronto_private.restaurant_premium_state(s.business_id,s.branch_id)<>'active'
  or not exists(select 1 from pronto_private.restaurant_tabs t
   where t.id=s.tab_id and t.business_id=s.business_id and t.branch_id=s.branch_id
    and (t.state='open' or (s.status='closed' and t.state='paid'
     and t.closed_at>now()-interval '30 minutes'))) then
   raise exception 'loyalty_session_unavailable' using errcode='42501'; end if;
 select coalesce(p.enabled,false) into v_enabled
 from pronto_private.loyalty_programs p where p.business_id=s.business_id;
 if not coalesce(v_enabled,false) then
  return jsonb_build_object('enabled',false,'verified',false); end if;
 select m.member_id into member from pronto_private.loyalty_verified_sessions m
 where m.session_id=s.id and m.business_id=s.business_id;
 if member is null then
  return jsonb_build_object('enabled',true,'verified',false); end if;
 if p_action='consent' then
  if s.status<>'authorized' then
   raise exception 'loyalty_session_closed' using errcode='42501'; end if;
  if (p_data ? 'marketing') is not true or jsonb_typeof(p_data->'marketing')<>'boolean'
   or p_data-array['marketing'] <> '{}'::jsonb then
   raise exception 'loyalty_invalid' using errcode='22023'; end if;
  v_want:=(p_data->>'marketing')::boolean;
  perform 1 from pronto_private.loyalty_members
    where business_id=s.business_id and id=member for update;
  select * into v_consent from pronto_private.loyalty_consents
   where business_id=s.business_id and member_id=member and purpose='marketing'
   order by event_seq desc limit 1;
  if coalesce(v_consent.revoked_at is null and v_consent.id is not null,false)<>v_want then
   insert into pronto_private.loyalty_consents
     (business_id,member_id,purpose,notice_version,revoked_at)
   values(s.business_id,member,'marketing','pronto-rewards-2026-12',
     case when v_want then null else now() end);
  end if;
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(s.business_id,null,'restaurant.loyalty_marketing_consent',
    jsonb_build_object('session_id',s.id,'enabled',v_want));
 end if;
 select (id is not null and revoked_at is null) into v_marketing
 from pronto_private.loyalty_consents
 where business_id=s.business_id and member_id=member and purpose='marketing'
 order by event_seq desc limit 1;
 select coalesce(sum(points_delta),0) into v_available
 from pronto_private.loyalty_ledger where business_id=s.business_id and member_id=member;
 select coalesce(sum(points_cost),0) into v_reserved
 from pronto_private.loyalty_redemptions
 where business_id=s.business_id and member_id=member
  and status='reserved' and expires_at>now();
 select coalesce(jsonb_agg(jsonb_build_object(
  'kind',x.kind,'points',x.points_delta,'at',x.created_at) order by x.created_at desc,x.id desc),'[]'::jsonb)
 into v_history from (
  select l.id,l.kind,l.points_delta,l.created_at from pronto_private.loyalty_ledger l
  where l.business_id=s.business_id and l.member_id=member
  order by l.created_at desc,l.id desc limit 20
 ) x;
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,
  'description',r.description,'points_cost',r.points_cost,'kind',r.kind)
  order by r.points_cost,r.id),'[]'::jsonb)
 into v_rewards from pronto_private.loyalty_rewards r
 where r.business_id=s.business_id and r.enabled
  and (r.branch_id is null or r.branch_id=s.branch_id)
  and r.starts_at<=now() and (r.ends_at is null or r.ends_at>now());
 return jsonb_build_object('enabled',true,'verified',true,
  'points',greatest(v_available-v_reserved,0),'points_debt',greatest(-v_available,0),
  'reserved',v_reserved,'marketing_consent',coalesce(v_marketing,false),
  'history',v_history,'rewards',v_rewards,'generated_at',now());
end $$;
revoke all on function public.pronto_restaurant_guest_loyalty(uuid,text,text,jsonb)
 from public,anon,authenticated;
grant execute on function public.pronto_restaurant_guest_loyalty(uuid,text,text,jsonb)
 to anon,authenticated;
