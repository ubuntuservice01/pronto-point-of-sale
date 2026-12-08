-- Non-monetary Rewards security candidate. No fiscal release or money benefits.
-- Private helpers remain unavailable to direct API calls.
-- Only a live verified session in the same occupancy may authorize a new benefit.
-- Use the same table/tab/session relationship for both public and staff paths.
create function pronto_private.loyalty_live_reward_identity(p_business uuid,p_branch uuid,p_tab uuid,p_member uuid,p_session uuid default null)
returns boolean language sql stable set search_path to '' as $fn$
 select exists(
  select 1 from pronto_private.loyalty_verified_sessions v
  join pronto_private.restaurant_guest_sessions s on s.id=v.session_id and s.business_id=v.business_id
  join pronto_private.restaurant_tabs t on t.id=s.tab_id and t.business_id=s.business_id
   and t.branch_id=s.branch_id and t.table_id=s.table_id
  join pronto_private.restaurant_table_qr q on q.table_id=s.table_id and q.business_id=s.business_id
   and q.branch_id=s.branch_id and q.slug=s.qr_slug and q.active
  where v.business_id=p_business and v.member_id=p_member and s.branch_id=p_branch
   and t.id=p_tab and t.state='open' and s.status='authorized' and s.credential_rotated and s.expires_at>now()
   and (p_session is null or s.id=p_session)
 )
$fn$;
create function pronto_private.loyalty_require_reward_eligible(p_business uuid,p_branch uuid,p_reward uuid,p_member uuid)
returns void language plpgsql set search_path to '' as $fn$
declare campaign_id uuid;
begin
 if pronto_private.restaurant_premium_state(p_business,p_branch) is distinct from 'active'
  or not exists(select 1 from pronto_private.loyalty_programs p where p.business_id=p_business and p.enabled)
  or not exists(select 1 from pronto_private.loyalty_rewards r where r.id=p_reward and r.business_id=p_business
   and (r.branch_id is null or r.branch_id=p_branch) and r.kind='benefit' and r.enabled
   and r.starts_at<=now() and (r.ends_at is null or r.ends_at>now()))
 then raise exception 'loyalty_reward_unavailable' using errcode='42501'; end if;
 select c.id into campaign_id from pronto_private.loyalty_campaigns c where c.reward_id=p_reward and c.business_id=p_business;
 if found and not pronto_private.loyalty_campaign_eligible(campaign_id,p_business,p_branch,p_member)
 then raise exception 'loyalty_campaign_not_eligible' using errcode='42501'; end if;
end $fn$;
revoke all on function pronto_private.loyalty_live_reward_identity(uuid,uuid,uuid,uuid,uuid),
 pronto_private.loyalty_require_reward_eligible(uuid,uuid,uuid,uuid) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION pronto_private.loyalty_campaign_eligible(p_campaign uuid, p_business uuid, p_branch uuid, p_member uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
   and v.branch_id=p_branch and v.member_id=p_member and v.eligible_cents>0
   having max(v.paid_at)<=now()-make_interval(days=>c.inactive_days)
  ))
  or
  (c.kind='frequency' and (select count(*) from pronto_private.loyalty_visits v
   where v.business_id=p_business and v.branch_id=p_branch and v.member_id=p_member
   and v.eligible_cents>0 and v.paid_at>=now()-make_interval(days=>c.window_days))>=c.min_visits)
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
$function$;

CREATE OR REPLACE FUNCTION public.pronto_restaurant_guest_reward_request(p_slug uuid, p_secret text, p_action text DEFAULT 'list'::text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s pronto_private.restaurant_guest_sessions%rowtype; m uuid;
 reward pronto_private.loyalty_rewards%rowtype;
 req pronto_private.loyalty_reward_requests%rowtype;
 k uuid; entries jsonb; out_status text; updated boolean;
begin
 perform pronto_private.restaurant_guest_require_post();
 if coalesce(p_secret,'') !~ '^[a-f0-9]{64}$'
  or coalesce(p_action,'') not in ('list','request','cancel')
  or jsonb_typeof(p_data) is distinct from 'object' or pg_column_size(p_data)>512 then
  raise exception 'loyalty_request_invalid' using errcode='22023'; end if;
 select * into s from pronto_private.restaurant_guest_sessions gs
  where gs.qr_slug=p_slug and gs.token_hash=extensions.digest(p_secret,'sha256')
   and gs.status='authorized' and gs.credential_rotated and gs.expires_at>now();
 if not found then raise exception 'loyalty_request_unavailable' using errcode='42501'; end if;
 if p_action<>'list' then
  -- Same ordering as QR lifecycle: QR -> tab -> session. Serialize the pending
  -- limit across devices and do not create a request after tab closure.
  perform 1 from pronto_private.restaurant_table_qr q where q.table_id=s.table_id
   and q.business_id=s.business_id and q.branch_id=s.branch_id and q.slug=p_slug and q.active for update;
  if not found then raise exception 'loyalty_request_unavailable' using errcode='42501'; end if;
  perform 1 from pronto_private.restaurant_tabs t where t.id=s.tab_id
   and t.business_id=s.business_id and t.branch_id=s.branch_id and t.table_id=s.table_id and t.state='open' for update;
  if not found then raise exception 'loyalty_request_unavailable' using errcode='42501'; end if;
  select * into s from pronto_private.restaurant_guest_sessions gs where gs.id=s.id
   and gs.qr_slug=p_slug and gs.token_hash=extensions.digest(p_secret,'sha256')
   and gs.status='authorized' and gs.credential_rotated and gs.expires_at>now() for update;
  if not found then raise exception 'loyalty_request_unavailable' using errcode='42501'; end if;
 end if;
 if pronto_private.restaurant_premium_state(s.business_id,s.branch_id) is distinct from 'active'
  or not exists(select 1 from pronto_private.loyalty_programs p
   where p.business_id=s.business_id and p.enabled)
  or not exists(select 1 from pronto_private.restaurant_table_qr q
   where q.slug=p_slug and q.table_id=s.table_id and q.business_id=s.business_id
    and q.branch_id=s.branch_id and q.active)
  then raise exception 'loyalty_request_unavailable' using errcode='42501'; end if;
 select v.member_id into m from pronto_private.loyalty_verified_sessions v
  where v.session_id=s.id and v.business_id=s.business_id;
 if m is null or not pronto_private.loyalty_live_reward_identity(s.business_id,s.branch_id,s.tab_id,m,s.id)
 then raise exception 'loyalty_identity_required' using errcode='42501'; end if;
 if p_action='list' then
  if p_data<>'{}'::jsonb then raise exception 'loyalty_request_invalid' using errcode='22023'; end if;
 else
  if coalesce(p_data->>'request_key','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
   or (p_action='request' and (
    coalesce(p_data->>'reward_id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    or p_data-array['request_key','reward_id']<>'{}'::jsonb))
   or (p_action='cancel' and p_data-array['request_key']<>'{}'::jsonb)
   then raise exception 'loyalty_request_invalid' using errcode='22023'; end if;
  k:=(p_data->>'request_key')::uuid;
  -- One shared key namespace across requests and holds, even across tabs.
  perform pg_advisory_xact_lock(hashtextextended('loyalty-request:'||s.business_id::text||':'||k::text,0));
  select * into req from pronto_private.loyalty_reward_requests
   where business_id=s.business_id and request_key=k;
  if found and (req.session_id<>s.id or req.member_id<>m or
   (p_action='request' and req.reward_id<>(p_data->>'reward_id')::uuid))
   then raise exception 'loyalty_request_conflict' using errcode='42501'; end if;
  if p_action='request' and req.id is null then
   if not exists(select 1 from pronto_private.restaurant_tabs t
    where t.id=s.tab_id and t.business_id=s.business_id and t.branch_id=s.branch_id
     and t.state='open' and t.bill_requested_at is null) then
     raise exception 'loyalty_tab_not_open' using errcode='42501'; end if;
   select * into reward from pronto_private.loyalty_rewards r
    where r.id=(p_data->>'reward_id')::uuid and r.business_id=s.business_id
     and (r.branch_id is null or r.branch_id=s.branch_id) and r.enabled
     and r.kind='benefit' and r.starts_at<=now()
     and (r.ends_at is null or r.ends_at>now());
   if not found then raise exception 'loyalty_reward_unavailable' using errcode='42501'; end if;
   if exists(select 1 from pronto_private.loyalty_redemptions d where d.business_id=s.business_id and d.request_key=k)
   then raise exception 'loyalty_request_conflict' using errcode='42501'; end if;
   if exists(select 1 from pronto_private.loyalty_reward_requests r
     where r.business_id=s.business_id and r.tab_id=s.tab_id and r.member_id=m and r.reward_id=reward.id and r.status='pending')
   then raise exception 'loyalty_reward_already_pending' using errcode='22023'; end if;
   if (select count(*) from pronto_private.loyalty_reward_requests r
      where r.business_id=s.business_id and r.tab_id=s.tab_id and r.member_id=m and r.status='pending')>=3 then
      raise exception 'loyalty_too_many_requests' using errcode='22023'; end if;
   insert into pronto_private.loyalty_reward_requests
    (business_id,branch_id,tab_id,session_id,reward_id,member_id,request_key)
   values(s.business_id,s.branch_id,s.tab_id,s.id,reward.id,m,k)
   on conflict(business_id,request_key) do nothing;
   select * into req from pronto_private.loyalty_reward_requests where business_id=s.business_id and request_key=k;
   if not found or req.session_id<>s.id or req.member_id<>m or req.reward_id<>reward.id or req.tab_id<>s.tab_id
   then raise exception 'loyalty_request_conflict' using errcode='42501'; end if;
  elsif p_action='cancel' and req.id is not null then
   update pronto_private.loyalty_reward_requests
    set status='cancelled',decided_at=now()
    where id=req.id and status='pending';
  end if;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('key',a.request_key,
  'reward_id',a.reward_id,'reward_name',a.reward_name,'points_cost',a.points_cost,
  'status',a.public_status,'created_at',a.created_at) order by a.created_at desc,a.request_key desc),'[]'::jsonb)
 into entries from (
  select r.request_key,r.reward_id,r.created_at,w.name as reward_name,w.points_cost,
   case when r.status='reserved' then
    coalesce((select case when l.status='reserved' and l.fulfilled_at is not null
      then 'fulfilled' else l.status end
     from pronto_private.loyalty_redemptions l
     where l.id=r.redemption_id),'reserved') else r.status end as public_status
  from pronto_private.loyalty_reward_requests r
  join pronto_private.loyalty_rewards w on w.id=r.reward_id and w.business_id=r.business_id
  where r.session_id=s.id and r.business_id=s.business_id
  order by r.created_at desc,r.id desc limit 12
 ) a;
 return jsonb_build_object('requests',entries);
end $function$;

CREATE OR REPLACE FUNCTION public.pronto_restaurant_loyalty_reservation(p_business uuid, p_branch uuid, p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); role_name text; visit pronto_private.restaurant_tabs%rowtype;
 reward pronto_private.loyalty_rewards%rowtype; hold pronto_private.loyalty_redemptions%rowtype;
 member uuid; member_count integer; available bigint; reserved bigint; key uuid;
 req pronto_private.loyalty_reward_requests%rowtype;
begin
 perform pronto_private.restaurant_guest_require_post();
 role_name:=pronto_private.restaurant_role(p_business,p_branch);
 if actor is null or coalesce(role_name,'') not in ('owner','manager','cashier')
  or (select business_type from public.pronto_businesses where id=p_business)<>'restaurant'
  or coalesce(p_action,'') not in ('reserve','release','lookup','fulfill')
  or jsonb_typeof(p_data) is distinct from 'object' or pg_column_size(p_data)>1024
 then raise exception 'loyalty_access_denied' using errcode='42501'; end if;
 if coalesce(p_data->>'request_key','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  then raise exception 'loyalty_reference_invalid' using errcode='22023'; end if;
 key:=(p_data->>'request_key')::uuid;
 -- Lookup may be performed after a lost HTTP response or disabled licence.
 select * into hold from pronto_private.loyalty_redemptions
  where business_id=p_business and request_key=key;
 if hold.id is not null and not exists(select 1
   from pronto_private.restaurant_tabs t where t.id=hold.tab_id
    and t.business_id=p_business and t.branch_id=p_branch) then
  raise exception 'loyalty_access_denied' using errcode='42501'; end if;
 if p_action in ('lookup','release') and p_data-array['request_key']<>'{}'::jsonb then
  raise exception 'loyalty_reference_invalid' using errcode='22023'; end if;
 if p_action='lookup' then
  return jsonb_build_object('matched',hold.id is not null,'status',hold.status,
   'redemption_id',hold.id,'points_cost',hold.points_cost,'expires_at',hold.expires_at,
   'fulfilled',hold.fulfilled_at is not null);
 end if;
 if p_action='fulfill' then
  if hold.id is null or p_data->'confirmed' is distinct from 'true'::jsonb
   or p_data-array['request_key','confirmed']<>'{}'::jsonb then
    raise exception 'loyalty_fulfillment_invalid' using errcode='22023'; end if;
  -- Checkout and request approval both lock the tab before member/hold rows.
  perform 1 from pronto_private.restaurant_tabs t where t.id=hold.tab_id and t.business_id=p_business
   and t.branch_id=p_branch and t.state='open' for update;
  if not found then raise exception 'loyalty_fulfillment_unavailable' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('loyalty-request:'||p_business::text||':'||key::text,0));
  select * into req from pronto_private.loyalty_reward_requests
   where business_id=p_business and request_key=key for update;
  perform 1 from pronto_private.loyalty_members where business_id=p_business
   and id=hold.member_id for update;
  select * into hold from pronto_private.loyalty_redemptions where id=hold.id for update;
  if hold.status='reserved' and hold.fulfilled_at is null then
   if req.id is not null and (req.status<>'reserved' or req.redemption_id is distinct from hold.id
    or req.tab_id<>hold.tab_id or req.member_id<>hold.member_id or req.reward_id<>hold.reward_id or req.branch_id<>p_branch)
   then raise exception 'loyalty_request_not_approved' using errcode='42501'; end if;
   if not pronto_private.loyalty_live_reward_identity(p_business,p_branch,hold.tab_id,hold.member_id,req.session_id)
   then raise exception 'loyalty_unverified_visit' using errcode='42501'; end if;
   perform pronto_private.loyalty_require_reward_eligible(p_business,p_branch,hold.reward_id,hold.member_id);
  end if;
  if hold.status='reserved' and hold.expires_at>now() and
   exists(select 1 from pronto_private.restaurant_tabs t where t.id=hold.tab_id
    and t.business_id=p_business and t.branch_id=p_branch and t.state='open') then
   if hold.fulfilled_at is null then
    update pronto_private.loyalty_redemptions set fulfilled_at=now(),
     fulfilled_by=actor where id=hold.id;
    insert into public.pronto_audit_events(business_id,actor_id,event,payload)
    values(p_business,actor,'restaurant.loyalty_benefit_delivered',
      jsonb_build_object('redemption_id',hold.id,'tab_id',hold.tab_id));
   end if;
   return jsonb_build_object('matched',true,'status','reserved','fulfilled',true);
  end if;
  raise exception 'loyalty_fulfillment_unavailable' using errcode='42501';
 end if;
 if p_action='release' then
  if hold.id is null then return jsonb_build_object('matched',false); end if;
  if not exists(select 1 from pronto_private.restaurant_tabs t
    where t.id=hold.tab_id and t.business_id=p_business and t.branch_id=p_branch)
   then raise exception 'loyalty_access_denied' using errcode='42501'; end if;
  -- Serialise balance-impacting reserve/release/checkout with member row.
  perform 1 from pronto_private.loyalty_members
   where id=hold.member_id and business_id=p_business for update;
  select * into hold from pronto_private.loyalty_redemptions where id=hold.id for update;
  if hold.status='reserved' then
   update pronto_private.loyalty_redemptions set status='released' where id=hold.id;
   insert into pronto_private.loyalty_ledger(business_id,member_id,kind,points_delta,redemption_id,actor_id)
    values(p_business,hold.member_id,'release',0,hold.id,actor)
    on conflict do nothing;
   insert into public.pronto_audit_events(business_id,actor_id,event,payload)
    values(p_business,actor,'restaurant.loyalty_reservation_released',
     jsonb_build_object('branch_id',p_branch,'redemption_id',hold.id));
   hold.status:='released';
  end if;
  return jsonb_build_object('matched',true,'redemption_id',hold.id,'status',hold.status);
 end if;
 -- Only a verified customer with an open tab can have a reward held.
 if pronto_private.restaurant_premium_state(p_business,p_branch) is distinct from 'active'
  or not exists(select 1 from pronto_private.loyalty_programs
   where business_id=p_business and enabled)
  or coalesce(p_data->>'reward_id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  or coalesce(p_data->>'tab_id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  or p_data-array['request_key','reward_id','tab_id']<>'{}'::jsonb then
  raise exception 'loyalty_reservation_invalid' using errcode='22023'; end if;
 select * into visit from pronto_private.restaurant_tabs
  where id=(p_data->>'tab_id')::uuid and business_id=p_business
   and branch_id=p_branch for update;
 if not found or visit.state<>'open' or visit.bill_requested_at is not null then
  raise exception 'loyalty_tab_not_open' using errcode='42501'; end if;
 select * into reward from pronto_private.loyalty_rewards
  where id=(p_data->>'reward_id')::uuid and business_id=p_business and enabled
   and kind='benefit' and (branch_id is null or branch_id=p_branch)
   and starts_at<=now() and (ends_at is null or ends_at>now());
 if not found then raise exception 'loyalty_reward_unavailable' using errcode='42501'; end if;
 select count(distinct v.member_id),min(v.member_id::text)::uuid into member_count,member
 from pronto_private.loyalty_verified_sessions v
 join pronto_private.restaurant_guest_sessions s on s.id=v.session_id
 where v.business_id=p_business and s.business_id=p_business
  and s.branch_id=p_branch and s.tab_id=visit.id;
 if member_count<>1 or member is null then
  raise exception 'loyalty_unverified_visit' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('loyalty-request:'||p_business::text||':'||key::text,0));
 select * into req from pronto_private.loyalty_reward_requests where business_id=p_business and request_key=key for update;
 if req.id is not null and (req.status not in ('pending','reserved') or req.tab_id<>visit.id
  or req.branch_id<>p_branch or req.member_id<>member or req.reward_id<>reward.id)
 then raise exception 'loyalty_request_not_approved' using errcode='42501'; end if;
 if not pronto_private.loyalty_live_reward_identity(p_business,p_branch,visit.id,member,req.session_id)
 then raise exception 'loyalty_unverified_visit' using errcode='42501'; end if;
 perform 1 from pronto_private.loyalty_members
  where id=member and business_id=p_business for update;
 -- Re-read after locks, so concurrent attempts with the same key are idempotent.
 select * into hold from pronto_private.loyalty_redemptions
  where business_id=p_business and request_key=key;
 if found then
  if hold.member_id<>member or hold.tab_id<>visit.id or hold.reward_id<>reward.id then
   raise exception 'loyalty_reservation_conflict' using errcode='40001'; end if;
  return jsonb_build_object('matched',true,'duplicate',true,'redemption_id',hold.id,'status',hold.status);
 end if;
 -- Re-check campaign/consent after the member lock, including direct staff reserves.
 perform pronto_private.loyalty_require_reward_eligible(p_business,p_branch,reward.id,member);
 perform pronto_private.loyalty_expire_member(p_business,member);
 select coalesce(sum(points_delta),0) into available
  from pronto_private.loyalty_ledger where business_id=p_business and member_id=member;
 select coalesce(sum(points_cost),0) into reserved from pronto_private.loyalty_redemptions
  where business_id=p_business and member_id=member
    and status='reserved' and expires_at>now();
 if available<0 or available-reserved<reward.points_cost then
  raise exception 'loyalty_insufficient_points' using errcode='22023'; end if;
 insert into pronto_private.loyalty_redemptions
  (business_id,member_id,reward_id,tab_id,request_key,expires_at,points_cost)
 values(p_business,member,reward.id,visit.id,key,now()+interval '15 minutes',reward.points_cost)
 returning * into hold;
 insert into pronto_private.loyalty_ledger
  (business_id,member_id,kind,points_delta,redemption_id,actor_id)
 values(p_business,member,'reserve',0,hold.id,actor);
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(p_business,actor,'restaurant.loyalty_reward_reserved',
  jsonb_build_object('branch_id',p_branch,'tab_id',visit.id,
   'reward_id',reward.id,'redemption_id',hold.id,'points_cost',hold.points_cost));
 return jsonb_build_object('matched',true,'duplicate',false,'status','reserved',
  'redemption_id',hold.id,'expires_at',hold.expires_at,
  'remaining_points',available-reserved-reward.points_cost);
end $function$;

CREATE OR REPLACE FUNCTION public.pronto_restaurant_loyalty_reward_decision(p_business uuid, p_branch uuid, p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); role_name text; req pronto_private.loyalty_reward_requests%rowtype;
 hold jsonb; entries jsonb;
begin
 perform pronto_private.restaurant_guest_require_post();
 role_name:=pronto_private.restaurant_role(p_business,p_branch);
 if actor is null or coalesce(role_name,'') not in ('owner','manager','cashier')
  or (select business_type from public.pronto_businesses where id=p_business)<>'restaurant'
  or coalesce(p_action,'') not in ('queue','approve','reject','fulfill')
  or jsonb_typeof(p_data) is distinct from 'object' or pg_column_size(p_data)>512
 then raise exception 'loyalty_decision_denied' using errcode='42501'; end if;
 if p_action='queue' then
  if p_data<>'{}'::jsonb then raise exception 'loyalty_decision_invalid' using errcode='22023'; end if;
 else
  if coalesce(p_data->>'request_id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    or p_data-array['request_id']<>'{}'::jsonb then
    raise exception 'loyalty_decision_invalid' using errcode='22023'; end if;
  select * into req from pronto_private.loyalty_reward_requests
   where id=(p_data->>'request_id')::uuid and business_id=p_business
    and branch_id=p_branch;
  if not found then raise exception 'loyalty_decision_denied' using errcode='42501'; end if;
  -- Avoid request -> tab lock inversion with checkout/cancellation cleanup.
  perform 1 from pronto_private.restaurant_tabs t where t.id=req.tab_id
   and t.business_id=p_business and t.branch_id=p_branch for update;
  if not found then raise exception 'loyalty_decision_denied' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('loyalty-request:'||p_business::text||':'||req.request_key::text,0));
  select * into req from pronto_private.loyalty_reward_requests
   where id=(p_data->>'request_id')::uuid and business_id=p_business and branch_id=p_branch for update;
  if not found then raise exception 'loyalty_decision_denied' using errcode='42501'; end if;
  if req.status='pending' then
   if p_action='approve' then
    -- The cashier is not allowed to manufacture a different member, tab or reward.
    hold:=public.pronto_restaurant_loyalty_reservation(p_business,p_branch,'reserve',
     jsonb_build_object('request_key',req.request_key,'tab_id',req.tab_id,
      'reward_id',req.reward_id));
    if hold->>'status'<>'reserved' then
     raise exception 'loyalty_reservation_failed' using errcode='22023'; end if;
    update pronto_private.loyalty_reward_requests
     set status='reserved',decided_by=actor,decided_at=now(),
      redemption_id=(hold->>'redemption_id')::uuid where id=req.id;
   elsif p_action='reject' then
    update pronto_private.loyalty_reward_requests
     set status='rejected',decided_by=actor,decided_at=now()
     where id=req.id;
   else
    raise exception 'loyalty_request_not_approved' using errcode='22023';
   end if;
   insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(p_business,actor,'restaurant.loyalty_reward_'||p_action,
    jsonb_build_object('branch_id',p_branch,'request_id',req.id,
     'tab_id',req.tab_id,'reward_id',req.reward_id));
  elsif p_action='fulfill' and req.status='reserved' then
   hold:=public.pronto_restaurant_loyalty_reservation(p_business,p_branch,'fulfill',
    jsonb_build_object('request_key',req.request_key,'confirmed',true));
   if hold->>'fulfilled'<>'true' then
    raise exception 'loyalty_fulfillment_failed' using errcode='22023'; end if;
  elsif p_action='approve' and req.status<>'reserved' then
   raise exception 'loyalty_decision_already_closed' using errcode='40001';
  end if;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',a.id,'request_key',a.request_key,'tab_id',a.tab_id,
   'session_reference',a.reference,'reward_name',a.reward_name,
   'points_cost',a.points_cost,'created_at',a.created_at)
    order by a.created_at,a.id),'[]'::jsonb) into entries
 from (
  select r.id,r.request_key,r.tab_id,s.reference,w.name as reward_name,
   r.created_at,w.points_cost
  from pronto_private.loyalty_reward_requests r
  join pronto_private.restaurant_guest_sessions s on s.id=r.session_id
  join pronto_private.loyalty_rewards w on w.id=r.reward_id
  where r.business_id=p_business and r.branch_id=p_branch and r.status='pending'
  order by r.created_at,r.id limit 50
 ) a;
 return jsonb_build_object('pending',entries,
  'to_fulfill',coalesce((
   select jsonb_agg(jsonb_build_object('id',r.id,'request_key',r.request_key,
    'reward_name',w.name,'points_cost',w.points_cost,'session_reference',g.reference)
    order by r.created_at,r.id)
   from pronto_private.loyalty_reward_requests r
   join pronto_private.loyalty_redemptions d on d.id=r.redemption_id
   join pronto_private.loyalty_rewards w on w.id=r.reward_id
   join pronto_private.restaurant_guest_sessions g on g.id=r.session_id
   where r.business_id=p_business and r.branch_id=p_branch
    and r.status='reserved' and d.status='reserved'
    and d.expires_at>now() and d.fulfilled_at is null
  ),'[]'::jsonb));
end $function$;

revoke execute on function public.pronto_restaurant_guest_reward_request(uuid,text,text,jsonb),
 public.pronto_restaurant_loyalty_reservation(uuid,uuid,text,jsonb),
 public.pronto_restaurant_loyalty_reward_decision(uuid,uuid,text,jsonb) from public;
revoke execute on function public.pronto_restaurant_loyalty_reservation(uuid,uuid,text,jsonb),
 public.pronto_restaurant_loyalty_reward_decision(uuid,uuid,text,jsonb) from anon;
grant execute on function public.pronto_restaurant_guest_reward_request(uuid,text,text,jsonb) to anon,authenticated;
grant execute on function public.pronto_restaurant_loyalty_reservation(uuid,uuid,text,jsonb),
 public.pronto_restaurant_loyalty_reward_decision(uuid,uuid,text,jsonb) to authenticated;

-- Surface delivered-but-released benefits for reconciliation without changing
-- the existing consume-on-paid rule or blocking legitimate sales/refunds.
create function pronto_private.loyalty_delivered_release_review()
returns trigger language plpgsql set search_path to '' as $fn$
begin
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(new.business_id,auth.uid(),'restaurant.loyalty_delivered_release_pending_review',
  jsonb_build_object('redemption_id',new.id,'tab_id',new.tab_id,
   'reward_id',new.reward_id,'points_cost',new.points_cost,
   'fulfilled_at',new.fulfilled_at));
 return new;
end $fn$;
revoke all on function pronto_private.loyalty_delivered_release_review() from public,anon,authenticated;
create trigger loyalty_delivered_release_review
after update of status on pronto_private.loyalty_redemptions
for each row when (old.status='reserved' and new.status='released' and old.fulfilled_at is not null)
execute function pronto_private.loyalty_delivered_release_review();
