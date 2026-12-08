-- Fase 10.3: opt-in, tenant-scoped campaigns linked only to non-monetary benefits.
-- No outbound messaging, fiscal discounts, bonus money or automatic credit.
alter table pronto_private.loyalty_members
 add column birthday_month smallint check(birthday_month between 1 and 12),
 add column birthday_day smallint check(birthday_day between 1 and 31),
 add constraint loyalty_birthday_shape check (
 (birthday_month is null and birthday_day is null) or
 (birthday_month is not null and birthday_day is not null and
  make_date(2000,birthday_month,1)+make_interval(days=>birthday_day-1)
    < make_date(2000,birthday_month,1)+interval '1 month')
 );

create table pronto_private.loyalty_campaigns (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.pronto_businesses(id),
 branch_id uuid not null,
 reward_id uuid not null unique references pronto_private.loyalty_rewards(id),
 title text not null check(length(btrim(title)) between 3 and 100),
 kind text not null check(kind in ('winback','frequency','birthday')),
 inactive_days integer check(inactive_days between 1 and 365),
 min_visits integer check(min_visits between 2 and 100),
 window_days integer not null default 30 check(window_days between 1 and 365),
 enabled boolean not null default false,
 starts_at timestamptz not null default now(),
 ends_at timestamptz,
 created_by uuid references auth.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key (business_id,branch_id) references public.pronto_branches(business_id,id),
 constraint loyalty_campaign_kind_params check(
  (kind='winback' and inactive_days is not null and min_visits is null)
  or (kind='frequency' and min_visits is not null and inactive_days is null)
  or (kind='birthday' and min_visits is null and inactive_days is null)
 ),
 constraint loyalty_campaign_period check(ends_at is null or ends_at>starts_at)
);
create index loyalty_campaign_branch_active on pronto_private.loyalty_campaigns
 (business_id,branch_id,kind) where enabled;
alter table pronto_private.loyalty_campaigns enable row level security;
revoke all on pronto_private.loyalty_campaigns from public,anon,authenticated;

-- Non-PII eligibility check, always bound to one tenant and its member.
-- Promotional campaigns require the latest explicit marketing consent.
create function pronto_private.loyalty_campaign_eligible(
 p_campaign uuid,p_business uuid,p_branch uuid,p_member uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(
 select 1 from pronto_private.loyalty_campaigns c
 join pronto_private.loyalty_rewards r on r.id=c.reward_id
 join pronto_private.loyalty_members m on m.business_id=c.business_id and m.id=p_member
 where c.id=p_campaign and c.business_id=p_business and c.branch_id=p_branch
 and c.enabled and c.starts_at<=now() and (c.ends_at is null or c.ends_at>now())
 and r.business_id=c.business_id and r.branch_id=c.branch_id
 and r.kind='benefit' and r.enabled and r.starts_at<=now()
 and (r.ends_at is null or r.ends_at>now())
 and exists(select 1 from pronto_private.loyalty_programs p
  where p.business_id=p_business and p.enabled)
 and exists(select 1 from pronto_private.loyalty_consents x
  where x.business_id=p_business and x.member_id=p_member
  and x.purpose='marketing' and x.revoked_at is null
  and x.event_seq=(select max(y.event_seq) from pronto_private.loyalty_consents y
   where y.business_id=p_business and y.member_id=p_member and y.purpose='marketing'))
 and (
  (c.kind='winback' and exists(
   select 1 from pronto_private.loyalty_visits v where v.business_id=p_business
   and v.branch_id=p_branch and v.member_id=p_member
   having max(v.paid_at)<=now()-make_interval(days=>c.inactive_days)
  ))
  or
  (c.kind='frequency' and (select count(*) from pronto_private.loyalty_visits v
   where v.business_id=p_business and v.branch_id=p_branch and v.member_id=p_member
   and v.paid_at>=now()-make_interval(days=>c.window_days))>=c.min_visits)
  or
  (c.kind='birthday' and m.birthday_month=extract(month from now() at time zone 'Africa/Maputo')::int
   and m.birthday_day=extract(day from now() at time zone 'Africa/Maputo')::int
   and exists(select 1 from pronto_private.loyalty_consents x
    where x.business_id=p_business and x.member_id=p_member and x.purpose='birthday'
    and x.revoked_at is null
    and x.event_seq=(select max(y.event_seq) from pronto_private.loyalty_consents y
     where y.business_id=p_business and y.member_id=p_member and y.purpose='birthday')))
 )
 );
$$;
revoke all on function pronto_private.loyalty_campaign_eligible(uuid,uuid,uuid,uuid)
 from public,anon,authenticated;

-- A direct attempt to request an offer cannot bypass segmentation.
create function pronto_private.loyalty_campaign_guard_request()
returns trigger language plpgsql security definer set search_path='' as $$
declare campaign pronto_private.loyalty_campaigns%rowtype;
begin
 select * into campaign from pronto_private.loyalty_campaigns
 where reward_id=new.reward_id and business_id=new.business_id;
 if found and (campaign.branch_id<>new.branch_id or not
   pronto_private.loyalty_campaign_eligible(campaign.id,new.business_id,
       new.branch_id,new.member_id)) then
   raise exception 'loyalty_campaign_not_eligible' using errcode='42501';
 end if;
 return new;
end $$;
create trigger loyalty_campaign_guard_request before insert
 on pronto_private.loyalty_reward_requests for each row
 execute function pronto_private.loyalty_campaign_guard_request();
revoke all on function pronto_private.loyalty_campaign_guard_request()
 from public,anon,authenticated;

-- Staff may create disabled campaigns, enable, disable and see counts.
-- No customer names, contacts, birthdays or lists are returned.
create function public.pronto_restaurant_campaigns(
 p_business uuid,p_branch uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); staff_role text; c pronto_private.loyalty_campaigns%rowtype;
 reward pronto_private.loyalty_rewards%rowtype; cid uuid; entries jsonb;
begin
 perform pronto_private.restaurant_guest_require_post();
 staff_role:=pronto_private.restaurant_role(p_business,p_branch);
 if actor is null or coalesce(staff_role,'') not in ('owner','manager','cashier')
 or p_action not in ('list','create','toggle')
 or jsonb_typeof(p_data) is distinct from 'object' or pg_column_size(p_data)>2048
 or (select business_type from public.pronto_businesses where id=p_business)<>'restaurant'
 then raise exception 'loyalty_campaign_denied' using errcode='42501'; end if;
 if p_action<>'list' and staff_role not in ('owner','manager') then
  raise exception 'loyalty_campaign_admin_only' using errcode='42501'; end if;
 if p_action='create' then
  if coalesce(p_data->>'reward_id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
   or p_data->>'kind' not in ('winback','frequency','birthday')
   or length(btrim(coalesce(p_data->>'title',''))) not between 3 and 100
   or (p_data->>'window_days') !~ '^[0-9]{1,3}$'
   or (p_data->>'window_days')::integer not between 1 and 365
   or (p_data->>'kind'='winback' and (coalesce(p_data->>'inactive_days','') !~ '^[0-9]{1,3}$'
    or (p_data->>'inactive_days')::integer not between 1 and 365))
   or (p_data->>'kind'='frequency' and (coalesce(p_data->>'min_visits','') !~ '^[0-9]{1,3}$'
    or (p_data->>'min_visits')::integer not between 2 and 100))
   or p_data-array['title','kind','reward_id','window_days','inactive_days','min_visits']<>'{}'::jsonb
  then raise exception 'loyalty_campaign_invalid' using errcode='22023'; end if;
  select * into reward from pronto_private.loyalty_rewards where
   id=(p_data->>'reward_id')::uuid and business_id=p_business and branch_id=p_branch
   and kind='benefit';
  if not found then raise exception 'loyalty_campaign_reward_invalid' using errcode='42501'; end if;
  insert into pronto_private.loyalty_campaigns
   (business_id,branch_id,reward_id,title,kind,window_days,inactive_days,min_visits,created_by)
  values(p_business,p_branch,reward.id,btrim(p_data->>'title'),p_data->>'kind',
   (p_data->>'window_days')::integer,
   case when p_data->>'kind'='winback' then (p_data->>'inactive_days')::integer else null end,
   case when p_data->>'kind'='frequency' then (p_data->>'min_visits')::integer else null end,actor)
  returning id into cid;
 elsif p_action='toggle' then
  if coalesce(p_data->>'campaign_id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
   or jsonb_typeof(p_data->'enabled')<>'boolean'
   or p_data-array['campaign_id','enabled']<>'{}'::jsonb then
    raise exception 'loyalty_campaign_invalid' using errcode='22023'; end if;
  update pronto_private.loyalty_campaigns set enabled=(p_data->>'enabled')::boolean,
   updated_at=now() where id=(p_data->>'campaign_id')::uuid
   and business_id=p_business and branch_id=p_branch returning id into cid;
  if cid is null then raise exception 'loyalty_campaign_not_found' using errcode='42501'; end if;
 elsif p_data<>'{}'::jsonb then raise exception 'loyalty_campaign_invalid' using errcode='22023';
 end if;
 if cid is not null then
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
  values(p_business,actor,'restaurant.loyalty_campaign_'||p_action,
   jsonb_build_object('branch_id',p_branch,'campaign_id',cid));
 end if;
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',a.id,'title',a.title,'kind',a.kind,'enabled',a.enabled,
  'reward_id',a.reward_id,'reward_name',a.reward_name,
  'window_days',a.window_days,'inactive_days',a.inactive_days,
  'min_visits',a.min_visits,'eligible_count',a.eligible_count)
  order by a.title,a.id),'[]'::jsonb) into entries
 from (
  select c.*,r.name as reward_name,
    (select count(*) from pronto_private.loyalty_members m where m.business_id=c.business_id
      and pronto_private.loyalty_campaign_eligible(c.id,c.business_id,c.branch_id,m.id)) as eligible_count
  from pronto_private.loyalty_campaigns c
  join pronto_private.loyalty_rewards r on r.id=c.reward_id
  where c.business_id=p_business and c.branch_id=p_branch
  order by c.created_at desc limit 50
 ) a;
 return jsonb_build_object('campaigns',entries);
end $$;
revoke all on function public.pronto_restaurant_campaigns(uuid,uuid,text,jsonb)
 from public,anon,authenticated;
grant execute on function public.pronto_restaurant_campaigns(uuid,uuid,text,jsonb)
 to authenticated;

-- Guest can store only birthday month/day via the already verified, rotated
-- QR secret. Consent is revocable and is separate from marketing consent.
create function public.pronto_restaurant_guest_birthday(
 p_slug uuid,p_secret text,p_action text default 'snapshot',
 p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare session_row pronto_private.restaurant_guest_sessions%rowtype;
 member uuid; want boolean; last_event pronto_private.loyalty_consents%rowtype;
begin
 perform pronto_private.restaurant_guest_require_post();
 if p_action not in ('snapshot','consent')
  or jsonb_typeof(p_data) is distinct from 'object' or pg_column_size(p_data)>512
  or coalesce(p_secret,'') !~ '^[a-f0-9]{64}$' then
  raise exception 'loyalty_birthday_invalid' using errcode='22023'; end if;
 -- Reuse exactly the existing client authentication, including Premium status.
 if (public.pronto_restaurant_guest_loyalty(p_slug,p_secret,'snapshot','{}'::jsonb)->>'verified')::boolean
    is distinct from true then raise exception 'loyalty_birthday_denied' using errcode='42501'; end if;
 select * into session_row from pronto_private.restaurant_guest_sessions s
 where s.qr_slug=p_slug and s.token_hash=extensions.digest(p_secret,'sha256')
  and s.status='authorized' and s.credential_rotated and s.expires_at>now();
 if not found then raise exception 'loyalty_birthday_denied' using errcode='42501'; end if;
 select member_id into member from pronto_private.loyalty_verified_sessions
 where session_id=session_row.id and business_id=session_row.business_id;
 if member is null then raise exception 'loyalty_birthday_denied' using errcode='42501'; end if;
 if p_action='consent' then
  if jsonb_typeof(p_data->'enabled')<>'boolean'
   or p_data-array['enabled','month','day']<>'{}'::jsonb then
   raise exception 'loyalty_birthday_invalid' using errcode='22023'; end if;
  want:=(p_data->>'enabled')::boolean;
  if want and (coalesce(p_data->>'month','') !~ '^[0-9]{1,2}$'
    or coalesce(p_data->>'day','') !~ '^[0-9]{1,2}$'
    or (p_data->>'month')::int not between 1 and 12
    or (p_data->>'day')::int not between 1 and 31
    or (make_date(2000,(p_data->>'month')::int,1)
      +((p_data->>'day')::int-1)*interval '1 day')
         >=make_date(2000,(p_data->>'month')::int,1)+interval '1 month')
  then raise exception 'loyalty_birthday_invalid' using errcode='22023'; end if;
  perform 1 from pronto_private.loyalty_members
  where business_id=session_row.business_id and id=member for update;
  update pronto_private.loyalty_members set
   birthday_month=case when want then (p_data->>'month')::int else null end,
   birthday_day=case when want then (p_data->>'day')::int else null end
  where business_id=session_row.business_id and id=member;
  insert into pronto_private.loyalty_consents
   (business_id,member_id,purpose,notice_version,revoked_at)
  values(session_row.business_id,member,'birthday','pronto-rewards-2026-12',
   case when want then null else now() end);
 end if;
 select * into last_event from pronto_private.loyalty_consents
  where business_id=session_row.business_id and member_id=member
   and purpose='birthday' order by event_seq desc limit 1;
 return jsonb_build_object('enabled',coalesce(last_event.id is not null
  and last_event.revoked_at is null,false));
end $$;
revoke all on function public.pronto_restaurant_guest_birthday(uuid,text,text,jsonb)
 from public,anon,authenticated;
grant execute on function public.pronto_restaurant_guest_birthday(uuid,text,text,jsonb)
 to anon,authenticated;

-- Personalized rewards are visible ONLY to eligible QR-verified members.
create or replace function public.pronto_restaurant_guest_loyalty(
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
 perform pronto_private.loyalty_expire_member(s.business_id,member);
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
  and r.starts_at<=now() and (r.ends_at is null or r.ends_at>now())
  and (not exists(select 1 from pronto_private.loyalty_campaigns c
        where c.business_id=s.business_id and c.reward_id=r.id)
   or exists(select 1 from pronto_private.loyalty_campaigns c
        where c.business_id=s.business_id and c.reward_id=r.id
         and pronto_private.loyalty_campaign_eligible(c.id,s.business_id,s.branch_id,member)));
 return jsonb_build_object('enabled',true,'verified',true,
  'points',greatest(v_available-v_reserved,0),'points_debt',greatest(-v_available,0),
  'reserved',v_reserved,'marketing_consent',coalesce(v_marketing,false),
  'history',v_history,'rewards',v_rewards,'generated_at',now());
end $$;
