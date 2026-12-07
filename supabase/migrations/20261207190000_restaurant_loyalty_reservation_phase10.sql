-- Fase 10: reversible, idempotent non-monetary reward reservations.
-- Restricted to kind='benefit' until financial/fiscal checkout integration is approved.
-- The programme and all rewards remain disabled by default.
alter table pronto_private.loyalty_redemptions
 add column sale_id uuid references public.pronto_sales(id),
 add column completed_at timestamptz;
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
  or p_action not in ('reserve','release','lookup')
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
   'redemption_id',hold.id,'points_cost',hold.points_cost,'expires_at',hold.expires_at);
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
 perform pronto_private.loyalty_release_expired(p_business,member);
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
   if h.expires_at<=new.closed_at then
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
