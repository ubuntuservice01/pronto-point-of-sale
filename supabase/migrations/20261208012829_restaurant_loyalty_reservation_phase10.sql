-- Fase 10: reversible, idempotent non-monetary reward reservations.
-- Restricted to kind='benefit' until financial/fiscal checkout integration is approved.
-- The programme and all rewards remain disabled by default.
alter table pronto_private.loyalty_redemptions
 add column sale_id uuid references public.pronto_sales(id),
 add column completed_at timestamptz,
 add column fulfilled_at timestamptz,
 add column fulfilled_by uuid references auth.users(id);
alter table pronto_private.loyalty_ledger
 drop constraint loyalty_ledger_kind_check,
 drop constraint loyalty_ledger_points_delta_check,
 drop constraint loyalty_grant_shape;
alter table pronto_private.loyalty_ledger
 add column redemption_id uuid references pronto_private.loyalty_redemptions(id);
alter table pronto_private.loyalty_ledger
 add constraint loyalty_ledger_kind_check
  check(kind in ('grant','refund_reversal','reserve','release','consume')),
 add constraint loyalty_ledger_points_delta_check
  check(points_delta<>0 or kind in ('reserve','release')),
 add constraint loyalty_grant_shape check(
  (kind='grant' and points_delta>0 and reverses_id is null
    and rule_version_id is not null and completed_visit_id is not null and redemption_id is null)
  or (kind='refund_reversal' and points_delta<0 and reverses_id is not null and redemption_id is null)
  or (kind in ('reserve','release') and points_delta=0 and redemption_id is not null and reverses_id is null)
  or (kind='consume' and points_delta<0 and redemption_id is not null and reverses_id is null)
 );
create unique index loyalty_ledger_redemption_event
 on pronto_private.loyalty_ledger(business_id,redemption_id,kind)
 where redemption_id is not null;
create index loyalty_reservations_member_pending
 on pronto_private.loyalty_redemptions(business_id,member_id,expires_at)
 where status='reserved';
create unique index loyalty_one_active_reward_per_tab
 on pronto_private.loyalty_redemptions(business_id,tab_id,reward_id)
 where status='reserved';

-- Capture a 0-point immutable release in the ledger; reservations themselves
-- have no financial effect and are counted separately from posted points.
create function pronto_private.loyalty_release_expired(p_business uuid,p_member uuid)
returns integer language plpgsql security definer set search_path='' as $$
declare hold pronto_private.loyalty_redemptions%rowtype;
 processed integer:=0;
begin
 for hold in select * from pronto_private.loyalty_redemptions
   where business_id=p_business and member_id=p_member
    and status='reserved' and expires_at<=now()
   order by created_at,id for update
 loop
  update pronto_private.loyalty_redemptions set status='released' where id=hold.id;
  insert into pronto_private.loyalty_ledger
    (business_id,member_id,kind,points_delta,redemption_id)
   values(hold.business_id,hold.member_id,'release',0,hold.id)
   on conflict do nothing;
  processed:=processed+1;
 end loop;
 return processed;
end $$;
revoke all on function pronto_private.loyalty_release_expired(uuid,uuid) from public,anon,authenticated;

create function public.pronto_restaurant_loyalty_reservation(
 p_business uuid,p_branch uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); role_name text; visit pronto_private.restaurant_tabs%rowtype;
 reward pronto_private.loyalty_rewards%rowtype; hold pronto_private.loyalty_redemptions%rowtype;
 member uuid; member_count integer; available bigint; reserved bigint; key uuid;
begin
 perform pronto_private.restaurant_guest_require_post();
 role_name:=pronto_private.restaurant_role(p_business,p_branch);
 if actor is null or coalesce(role_name,'') not in ('owner','manager','cashier')
  or (select business_type from public.pronto_businesses where id=p_business)<>'restaurant'
  or p_action not in ('reserve','release','lookup','fulfill')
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
 if p_action='lookup' then
  return jsonb_build_object('matched',hold.id is not null,'status',hold.status,
   'redemption_id',hold.id,'points_cost',hold.points_cost,'expires_at',hold.expires_at,
   'fulfilled',hold.fulfilled_at is not null);
 end if;
 if p_action='fulfill' then
  if hold.id is null or p_data->'confirmed' is distinct from 'true'::jsonb
   or p_data-array['request_key','confirmed']<>'{}'::jsonb then
    raise exception 'loyalty_fulfillment_invalid' using errcode='22023'; end if;
  perform 1 from pronto_private.loyalty_members where business_id=p_business
   and id=hold.member_id for update;
  select * into hold from pronto_private.loyalty_redemptions where id=hold.id for update;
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
 if pronto_private.restaurant_premium_state(p_business,p_branch)<>'active'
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
end $$;
revoke all on function public.pronto_restaurant_loyalty_reservation(uuid,uuid,text,jsonb)
 from public,anon,authenticated;
grant execute on function public.pronto_restaurant_loyalty_reservation(uuid,uuid,text,jsonb)
 to authenticated;

-- Commit the debit only after the existing checkout confirms the sale.
-- This trigger does not change invoice totals, cash, stock or fiscal documents.
create function pronto_private.loyalty_consume_on_paid() returns trigger
language plpgsql security definer set search_path='' as $$
declare h pronto_private.loyalty_redemptions%rowtype; m uuid;
begin
 if new.state<>'paid' or old.state='paid' or new.sale_id is null then return new; end if;
 for m in select distinct member_id from pronto_private.loyalty_redemptions
   where tab_id=new.id and business_id=new.business_id and status='reserved'
   order by member_id loop
  perform 1 from pronto_private.loyalty_members where id=m and business_id=new.business_id for update;
  for h in select * from pronto_private.loyalty_redemptions
     where tab_id=new.id and business_id=new.business_id and member_id=m and status='reserved'
     order by created_at,id for update
  loop
   if h.expires_at<=new.closed_at or h.fulfilled_at is null then
    update pronto_private.loyalty_redemptions set status='released' where id=h.id;
    insert into pronto_private.loyalty_ledger(business_id,member_id,kind,points_delta,redemption_id)
     values(new.business_id,m,'release',0,h.id) on conflict do nothing;
   else
    update pronto_private.loyalty_redemptions
     set status='consumed',sale_id=new.sale_id,completed_at=new.closed_at where id=h.id;
    insert into pronto_private.loyalty_ledger
     (business_id,member_id,kind,points_delta,redemption_id)
     values(new.business_id,m,'consume',-h.points_cost,h.id)
     on conflict do nothing;
   end if;
  end loop;
 end loop;
 return new;
exception when others then
 begin
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(new.business_id,null,'restaurant.loyalty_consume_pending_review',
    jsonb_build_object('tab_id',new.id,'sale_id',new.sale_id,'error_code',sqlstate));
 exception when others then null;
 end;
 return new;
end $$;
revoke all on function pronto_private.loyalty_consume_on_paid() from public,anon,authenticated;
create trigger loyalty_zz_consume_on_paid after update of state on pronto_private.restaurant_tabs
 for each row when(new.state='paid' and old.state is distinct from new.state)
 execute function pronto_private.loyalty_consume_on_paid();


-- Fase 10: guest selects a benefit; only staff can reserve it.
-- All requests remain private and are never an instruction to discount a sale.
create table pronto_private.loyalty_reward_requests (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.pronto_businesses(id),
 branch_id uuid not null,
 tab_id uuid not null references pronto_private.restaurant_tabs(id),
 session_id uuid not null references pronto_private.restaurant_guest_sessions(id),
 reward_id uuid not null references pronto_private.loyalty_rewards(id),
 member_id uuid not null,
 request_key uuid not null,
 status text not null default 'pending'
  check(status in ('pending','reserved','rejected','cancelled')),
 redemption_id uuid references pronto_private.loyalty_redemptions(id),
 created_at timestamptz not null default now(),
 decided_at timestamptz,
 decided_by uuid references auth.users(id),
 unique(business_id,request_key),
 foreign key(business_id,member_id) references pronto_private.loyalty_members(business_id,id),
 foreign key(business_id,branch_id) references public.pronto_branches(business_id,id),
 constraint loyalty_reward_request_decision check(
  (status='pending' and decided_at is null and decided_by is null and redemption_id is null)
  or (status='cancelled' and decided_at is not null and redemption_id is null)
  or (status='rejected' and decided_at is not null and decided_by is not null and redemption_id is null)
  or (status='reserved' and decided_at is not null and decided_by is not null and redemption_id is not null))
);
create index loyalty_reward_requests_queue on pronto_private.loyalty_reward_requests
 (business_id,branch_id,created_at,id) where status='pending';
create unique index loyalty_reward_one_pending_per_session_reward
 on pronto_private.loyalty_reward_requests(session_id,reward_id) where status='pending';
alter table pronto_private.loyalty_reward_requests enable row level security;
revoke all on pronto_private.loyalty_reward_requests from public,anon,authenticated;

create function public.pronto_restaurant_guest_reward_request(
 p_slug uuid,p_secret text,p_action text default 'list',p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s pronto_private.restaurant_guest_sessions%rowtype; m uuid;
 reward pronto_private.loyalty_rewards%rowtype;
 req pronto_private.loyalty_reward_requests%rowtype;
 k uuid; entries jsonb; out_status text; updated boolean;
begin
 perform pronto_private.restaurant_guest_require_post();
 if coalesce(p_secret,'') !~ '^[a-f0-9]{64}$'
  or p_action not in ('list','request','cancel')
  or jsonb_typeof(p_data) is distinct from 'object' or pg_column_size(p_data)>512 then
  raise exception 'loyalty_request_invalid' using errcode='22023'; end if;
 select * into s from pronto_private.restaurant_guest_sessions gs
  where gs.qr_slug=p_slug and gs.token_hash=extensions.digest(p_secret,'sha256')
   and gs.status='authorized' and gs.credential_rotated and gs.expires_at>now();
 if not found or pronto_private.restaurant_premium_state(s.business_id,s.branch_id)<>'active'
  or not exists(select 1 from pronto_private.loyalty_programs p
   where p.business_id=s.business_id and p.enabled)
  or not exists(select 1 from pronto_private.restaurant_table_qr q
   where q.slug=p_slug and q.table_id=s.table_id and q.business_id=s.business_id
    and q.branch_id=s.branch_id and q.active)
  then raise exception 'loyalty_request_unavailable' using errcode='42501'; end if;
 select v.member_id into m from pronto_private.loyalty_verified_sessions v
  where v.session_id=s.id and v.business_id=s.business_id;
 if m is null then raise exception 'loyalty_identity_required' using errcode='42501'; end if;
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
  select * into req from pronto_private.loyalty_reward_requests
   where business_id=s.business_id and request_key=k;
  if found and (req.session_id<>s.id or req.member_id<>m or
   (p_action='request' and req.reward_id<>(p_data->>'reward_id')::uuid))
   then raise exception 'loyalty_request_conflict' using errcode='42501'; end if;
  if p_action='request' and not found then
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
   if (select count(*) from pronto_private.loyalty_reward_requests r
      where r.session_id=s.id and r.status='pending')>=3 then
      raise exception 'loyalty_too_many_requests' using errcode='22023'; end if;
   insert into pronto_private.loyalty_reward_requests
    (business_id,branch_id,tab_id,session_id,reward_id,member_id,request_key)
   values(s.business_id,s.branch_id,s.tab_id,s.id,reward.id,m,k)
   on conflict(business_id,request_key) do nothing;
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
end $$;
revoke all on function public.pronto_restaurant_guest_reward_request(uuid,text,text,jsonb)
 from public,anon,authenticated;
grant execute on function public.pronto_restaurant_guest_reward_request(uuid,text,text,jsonb)
 to anon,authenticated;

create function public.pronto_restaurant_loyalty_reward_decision(
 p_business uuid,p_branch uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); role_name text; req pronto_private.loyalty_reward_requests%rowtype;
 hold jsonb; entries jsonb;
begin
 perform pronto_private.restaurant_guest_require_post();
 role_name:=pronto_private.restaurant_role(p_business,p_branch);
 if actor is null or coalesce(role_name,'') not in ('owner','manager','cashier')
  or (select business_type from public.pronto_businesses where id=p_business)<>'restaurant'
  or p_action not in ('queue','approve','reject','fulfill')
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
    and branch_id=p_branch for update;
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
end $$;
revoke all on function public.pronto_restaurant_loyalty_reward_decision(uuid,uuid,text,jsonb)
 from public,anon,authenticated;
grant execute on function public.pronto_restaurant_loyalty_reward_decision(uuid,uuid,text,jsonb)
 to authenticated;


-- Close all outstanding guest intentions when the visit ends. On non-paid
-- closure, release every unused hold immediately; never charge for cancellation.
create function pronto_private.loyalty_closed_tab_cleanup() returns trigger
language plpgsql security definer set search_path='' as $$
declare mid uuid; hold pronto_private.loyalty_redemptions%rowtype;
begin
 if old.state<>'open' or new.state='open' then return new; end if;
 update pronto_private.loyalty_reward_requests
 set status='cancelled',decided_at=now()
 where tab_id=new.id and business_id=new.business_id and status='pending';
 if new.state<>'paid' then
  for mid in select distinct member_id from pronto_private.loyalty_redemptions
   where tab_id=new.id and business_id=new.business_id and status='reserved'
   order by member_id loop
   perform 1 from pronto_private.loyalty_members
    where business_id=new.business_id and id=mid for update;
   for hold in select * from pronto_private.loyalty_redemptions
    where tab_id=new.id and business_id=new.business_id and member_id=mid
     and status='reserved' for update loop
    update pronto_private.loyalty_redemptions set status='released'
     where id=hold.id;
    insert into pronto_private.loyalty_ledger
     (business_id,member_id,kind,points_delta,redemption_id)
    values(new.business_id,mid,'release',0,hold.id) on conflict do nothing;
   end loop;
  end loop;
 end if;
 return new;
exception when others then
 begin
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(new.business_id,null,'restaurant.loyalty_closed_tab_pending_review',
    jsonb_build_object('tab_id',new.id,'error_code',sqlstate));
 exception when others then null; end;
 return new;
end $$;
revoke all on function pronto_private.loyalty_closed_tab_cleanup() from public,anon,authenticated;
create trigger loyalty_closed_tab_cleanup after update of state on pronto_private.restaurant_tabs
 for each row when(old.state='open' and new.state is distinct from old.state)
 execute function pronto_private.loyalty_closed_tab_cleanup();


-- Fase 10.1: expiring FIFO grants, backed reservations, and refund-safe expiry.
-- Append-only movement ledger; all mutable allocation metadata remains private.
-- This migration is on the draft PR and has not been deployed to production.
alter table pronto_private.loyalty_programs
 add column points_validity_days integer not null default 365
 check (points_validity_days between 1 and 730);

create table pronto_private.loyalty_point_lots (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 member_id uuid not null,
 grant_ledger_id uuid not null unique references pronto_private.loyalty_ledger(id),
 original_points integer not null check (original_points>0),
 reversed_points integer not null default 0 check (reversed_points>=0),
 expired_points integer not null default 0 check (expired_points>=0),
 granted_at timestamptz not null,
 expires_at timestamptz not null,
 foreign key (business_id,member_id) references pronto_private.loyalty_members(business_id,id),
 unique (business_id,member_id,id),
 constraint loyalty_lot_bounds check (reversed_points+expired_points<=original_points),
 constraint loyalty_lot_dates check (expires_at>granted_at)
);
create index loyalty_point_lots_fifo
 on pronto_private.loyalty_point_lots(business_id,member_id,expires_at,granted_at,id);

create table pronto_private.loyalty_lot_allocations (
 redemption_id uuid not null references pronto_private.loyalty_redemptions(id),
 lot_id uuid not null references pronto_private.loyalty_point_lots(id),
 business_id uuid not null,
 member_id uuid not null,
 points integer not null check(points>0),
 status text not null default 'reserved' check(status in ('reserved','consumed','released')),
 created_at timestamptz not null default now(),
 primary key(redemption_id,lot_id),
 foreign key(business_id,member_id,lot_id)
  references pronto_private.loyalty_point_lots(business_id,member_id,id)
);
create index loyalty_lot_allocations_active
 on pronto_private.loyalty_lot_allocations(lot_id,status) where status in ('reserved','consumed');

alter table pronto_private.loyalty_point_lots enable row level security;
alter table pronto_private.loyalty_lot_allocations enable row level security;
revoke all on pronto_private.loyalty_point_lots from public,anon,authenticated;
revoke all on pronto_private.loyalty_lot_allocations from public,anon,authenticated;

alter table pronto_private.loyalty_ledger
 add column point_lot_id uuid references pronto_private.loyalty_point_lots(id);
alter table pronto_private.loyalty_ledger
 drop constraint loyalty_ledger_kind_check,
 drop constraint loyalty_ledger_points_delta_check,
 drop constraint loyalty_grant_shape;
alter table pronto_private.loyalty_ledger
 add constraint loyalty_ledger_kind_check
  check(kind in ('grant','refund_reversal','reserve','release','consume','expire')),
 add constraint loyalty_ledger_points_delta_check
  check(points_delta<>0 or kind in ('reserve','release','refund_reversal')),
 add constraint loyalty_grant_shape check(
   (kind='grant' and points_delta>0 and reverses_id is null
    and rule_version_id is not null and completed_visit_id is not null
    and redemption_id is null and point_lot_id is null)
   or (kind='refund_reversal' and points_delta<=0 and reverses_id is not null
    and redemption_id is null and point_lot_id is null)
   or (kind in ('reserve','release') and points_delta=0 and redemption_id is not null
    and reverses_id is null and point_lot_id is null)
   or (kind='consume' and points_delta<0 and redemption_id is not null
    and reverses_id is null and point_lot_id is null)
   or (kind='expire' and points_delta<0 and point_lot_id is not null
    and redemption_id is null and reverses_id is null)
 );

-- Do not debit twice after an expiry. Keep a zero-value immutable refund
-- record when the entire original grant has already expired.
create function pronto_private.loyalty_refund_cap()
returns trigger language plpgsql security definer set search_path='' as $$
declare lot pronto_private.loyalty_point_lots%rowtype;
begin
 if new.kind='refund_reversal' then
  select * into lot from pronto_private.loyalty_point_lots
   where grant_ledger_id=new.reverses_id and business_id=new.business_id
    and member_id=new.member_id for update;
  if not found then raise exception 'loyalty_lot_not_found' using errcode='22023'; end if;
  new.points_delta:=-greatest(0,lot.original_points-lot.expired_points);
 end if;
 return new;
end $$;
create trigger loyalty_refund_cap before insert on pronto_private.loyalty_ledger
 for each row execute function pronto_private.loyalty_refund_cap();
revoke all on function pronto_private.loyalty_refund_cap()
 from public,anon,authenticated;

-- Every immutable credit generates a lot with a fixed, historic expiry.
create function pronto_private.loyalty_lots_on_ledger()
returns trigger language plpgsql security definer set search_path='' as $$
declare days_valid integer; affected uuid;
begin
 if new.kind='grant' then
  select points_validity_days into days_valid
   from pronto_private.loyalty_programs where business_id=new.business_id;
  insert into pronto_private.loyalty_point_lots
   (business_id,member_id,grant_ledger_id,original_points,granted_at,expires_at)
  values(new.business_id,new.member_id,new.id,new.points_delta,new.created_at,
   new.created_at+make_interval(days=>coalesce(days_valid,365)));
 elsif new.kind='refund_reversal' then
  -- Cancel holds tied to a refunded credit before recording the reversal.
  select id into affected from pronto_private.loyalty_point_lots
   where grant_ledger_id=new.reverses_id and business_id=new.business_id
    and member_id=new.member_id for update;
  if affected is not null then
   update pronto_private.loyalty_redemptions d set status='released'
    where d.business_id=new.business_id and d.member_id=new.member_id
     and d.status='reserved'
     and exists(select 1 from pronto_private.loyalty_lot_allocations a
       where a.redemption_id=d.id and a.lot_id=affected and a.status='reserved');
   insert into pronto_private.loyalty_ledger
    (business_id,member_id,kind,points_delta,redemption_id)
   select d.business_id,d.member_id,'release',0,d.id
   from pronto_private.loyalty_redemptions d
   where d.business_id=new.business_id and d.member_id=new.member_id
    and d.status='released' and exists(
      select 1 from pronto_private.loyalty_lot_allocations a
      where a.redemption_id=d.id and a.lot_id=affected)
   on conflict do nothing;
   update pronto_private.loyalty_point_lots
    set reversed_points=-new.points_delta where id=affected;
  end if;
 end if;
 return new;
end $$;
create trigger loyalty_lots_on_ledger after insert on pronto_private.loyalty_ledger
 for each row execute function pronto_private.loyalty_lots_on_ledger();
revoke all on function pronto_private.loyalty_lots_on_ledger()
 from public,anon,authenticated;

-- At reservation time, pin exact points to the oldest expiring grants.
-- The existing staff RPC already locks the member before INSERT; lock each lot
-- additionally and refuse a reservation which cannot be funded by valid lots.
create function pronto_private.loyalty_lots_on_reservation()
returns trigger language plpgsql security definer set search_path='' as $$
declare lot pronto_private.loyalty_point_lots%rowtype;
 spent integer; blocked integer; free_points integer; take_points integer;
 remainder integer:=new.points_cost;
begin
 if new.status<>'reserved' then return new; end if;
 for lot in select * from pronto_private.loyalty_point_lots
  where business_id=new.business_id and member_id=new.member_id and expires_at>now()
  order by expires_at,granted_at,id for update
 loop
  select coalesce(sum(points) filter(where status='consumed'),0),
         coalesce(sum(points) filter(where status='reserved'),0)
    into spent,blocked from pronto_private.loyalty_lot_allocations
   where lot_id=lot.id;
  free_points:=greatest(0,lot.original_points-lot.reversed_points-
    lot.expired_points-spent-blocked);
  take_points:=least(free_points,remainder);
  if take_points>0 then
   insert into pronto_private.loyalty_lot_allocations
    (redemption_id,lot_id,business_id,member_id,points)
   values(new.id,lot.id,new.business_id,new.member_id,take_points);
   remainder:=remainder-take_points;
  end if;
  exit when remainder=0;
 end loop;
 if remainder<>0 then
  raise exception 'loyalty_fifo_insufficient_points' using errcode='22023';
 end if;
 return new;
end $$;
create trigger loyalty_lots_on_reservation after insert on pronto_private.loyalty_redemptions
 for each row execute function pronto_private.loyalty_lots_on_reservation();
revoke all on function pronto_private.loyalty_lots_on_reservation()
 from public,anon,authenticated;

create function pronto_private.loyalty_lots_reservation_status()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.status='reserved' and new.status in ('consumed','released') then
  update pronto_private.loyalty_lot_allocations
   set status=new.status
   where redemption_id=new.id and status='reserved';
 end if;
 return new;
end $$;
create trigger loyalty_lots_reservation_status
 after update of status on pronto_private.loyalty_redemptions
 for each row execute function pronto_private.loyalty_lots_reservation_status();
revoke all on function pronto_private.loyalty_lots_reservation_status()
 from public,anon,authenticated;

-- Explicit, repeat-safe expiry. Run under the same member lock as checkout.
-- Points allocated to a live hold survive the lot deadline until the hold is
-- fulfilled or released; a later release will be expired at the next sweep.
create function pronto_private.loyalty_expire_member(p_business uuid,p_member uuid)
returns integer language plpgsql security definer set search_path='' as $$
declare lot pronto_private.loyalty_point_lots%rowtype;
 spent integer; blocked integer; free_points integer; processed integer:=0;
begin
 perform 1 from pronto_private.loyalty_members
  where business_id=p_business and id=p_member for update;
 if not found then return 0; end if;
 perform pronto_private.loyalty_release_expired(p_business,p_member);
 for lot in select * from pronto_private.loyalty_point_lots
  where business_id=p_business and member_id=p_member and expires_at<=now()
  order by expires_at,granted_at,id for update
 loop
  select coalesce(sum(points) filter(where status='consumed'),0),
         coalesce(sum(points) filter(where status='reserved'),0)
   into spent,blocked
   from pronto_private.loyalty_lot_allocations where lot_id=lot.id;
  free_points:=greatest(0,lot.original_points-lot.reversed_points-
   lot.expired_points-spent-blocked);
  if free_points>0 then
   update pronto_private.loyalty_point_lots
    set expired_points=expired_points+free_points where id=lot.id;
   insert into pronto_private.loyalty_ledger
    (business_id,member_id,kind,points_delta,point_lot_id)
   values(p_business,p_member,'expire',-free_points,lot.id);
   processed:=processed+free_points;
  end if;
 end loop;
 return processed;
end $$;
revoke all on function pronto_private.loyalty_expire_member(uuid,uuid)
 from public,anon,authenticated;

-- Refresh expired lots before exposing any QR wallet balance. No new public API.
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
  and r.starts_at<=now() and (r.ends_at is null or r.ends_at>now());
 return jsonb_build_object('enabled',true,'verified',true,
  'points',greatest(v_available-v_reserved,0),'points_debt',greatest(-v_available,0),
  'reserved',v_reserved,'marketing_consent',coalesce(v_marketing,false),
  'history',v_history,'rewards',v_rewards,'generated_at',now());
end $$;


-- Batch executor for a separate, opt-in pg_cron job. No scheduling happens
-- in the migration itself: a production release must explicitly enable it.
-- Each run is bounded and skips members already being processed elsewhere.
create function pronto_private.loyalty_expire_due_batch(p_limit integer default 100)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m record;
  members_processed integer:=0;
  points_expired bigint:=0;
  batch_points integer;
begin
 if p_limit is null or p_limit<1 or p_limit>500 then
  raise exception 'loyalty_expiry_batch_limit_invalid' using errcode='22023';
 end if;
 for m in
  select lm.business_id, lm.id as member_id
  from pronto_private.loyalty_members lm
  where exists (
   select 1 from pronto_private.loyalty_point_lots l
   where l.business_id=lm.business_id and l.member_id=lm.id
    and l.expires_at<=now()
    and l.original_points-l.reversed_points-l.expired_points >
      coalesce((select sum(a.points)
        from pronto_private.loyalty_lot_allocations a
        where a.lot_id=l.id and a.status in ('reserved','consumed')),0)
  ) or exists (
   select 1 from pronto_private.loyalty_redemptions d
   where d.business_id=lm.business_id and d.member_id=lm.id
    and d.status='reserved' and d.expires_at<=now()
  )
  order by lm.business_id,lm.id
  limit p_limit
  for update of lm skip locked
 loop
  batch_points:=pronto_private.loyalty_expire_member(m.business_id,m.member_id);
  points_expired:=points_expired+batch_points;
  members_processed:=members_processed+1;
 end loop;
 return jsonb_build_object('members_processed',members_processed,
   'points_expired',points_expired,'batch_limit',p_limit,'completed_at',now());
end $$;
-- Internal only; do not grant Data API callers access to point mutation.
revoke all on function pronto_private.loyalty_expire_due_batch(integer)
 from public,anon,authenticated;
