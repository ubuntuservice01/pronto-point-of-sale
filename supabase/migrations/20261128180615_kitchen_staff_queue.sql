alter table public.pronto_memberships drop constraint pronto_memberships_role_check;
alter table public.pronto_memberships add constraint pronto_memberships_role_check
 check(role in ('owner','manager','cashier','stock','finance','kitchen'));

-- Commercial RPCs and policies continue to use member_role. Kitchen staff are
-- admitted only by the kitchen endpoints, with the same licence/access checks.
create function pronto_private.active_member_role(target_business uuid)
returns text language sql stable security definer set search_path='' as $$
 select m.role
 from public.pronto_memberships m
 join public.pronto_businesses b on b.id=m.business_id
 join public.pronto_subscriptions s on s.business_id=b.id
 where m.business_id=target_business and m.user_id=(select auth.uid())
  and m.active and b.status='active' and not s.cancelled and s.expires_at>now()
  and (m.role='owner' or pronto_private.staff_access_allowed(m.business_id,m.user_id))
$$;
revoke all on function pronto_private.active_member_role(uuid) from public,anon,authenticated;

create or replace function pronto_private.member_role(target_business uuid)
returns text language sql stable security definer set search_path='' as $$
 select nullif(pronto_private.active_member_role(target_business),'kitchen')
$$;

create function public.pronto_kitchen_businesses()
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'status',b.status,
  'business_type',b.business_type) order by b.name,b.id),'[]'::jsonb)
 from public.pronto_memberships m join public.pronto_businesses b on b.id=m.business_id
 where m.user_id=(select auth.uid()) and m.role='kitchen' and m.active
  and b.status='active' and b.business_type<>'pharmacy'
$$;
revoke all on function public.pronto_kitchen_businesses() from public,anon,authenticated;
grant execute on function public.pronto_kitchen_businesses() to authenticated;

create function pronto_private.require_kitchen(p_business uuid)
returns void language plpgsql stable security definer set search_path='' as $$
begin
 if pronto_private.active_member_role(p_business) is distinct from 'kitchen' or
  not exists(select 1 from public.pronto_businesses b where b.id=p_business and b.business_type<>'pharmacy') then
  raise exception 'kitchen_access_denied' using errcode='42501';
 end if;
end $$;
revoke all on function pronto_private.require_kitchen(uuid) from public,anon,authenticated;

create index restaurant_open_kitchen_queue
 on pronto_private.restaurant_tab_items(tab_id,added_at,id) where kitchen_status in ('queued','preparing');

create function public.pronto_kitchen_queue(
 p_business uuid,p_branch uuid,p_after_time timestamptz,p_after_id uuid
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_allowed uuid[];
begin
 perform pronto_private.require_kitchen(p_business);
 if (p_after_time is null)<>(p_after_id is null) then
  raise exception 'kitchen_cursor_invalid' using errcode='22023';
 end if;
 select allowed_branch_ids into v_allowed from public.pronto_memberships
 where business_id=p_business and user_id=(select auth.uid());
 if p_branch is not null and not exists(select 1 from public.pronto_branches b
  where b.id=p_branch and b.business_id=p_business and b.active and (v_allowed is null or b.id=any(v_allowed))) then
  raise exception 'kitchen_access_denied' using errcode='42501';
 end if;
 return (
  with allowed_branches as materialized (
   select b.id,b.name from public.pronto_branches b
   where b.business_id=p_business and b.active and (v_allowed is null or b.id=any(v_allowed))
  ), page as materialized (
   select i.id,i.tab_id,b.id as branch_id,b.name as branch_name,
    coalesce(m.name,t.customer_label) as order_label,i.product_name,i.quantity,i.unit,
    i.kitchen_note,i.kitchen_status,i.added_at
   from pronto_private.restaurant_tab_items i
   join pronto_private.restaurant_tabs t on t.id=i.tab_id and t.business_id=p_business and t.state='open'
   join allowed_branches b on b.id=t.branch_id
   left join pronto_private.restaurant_tables m on m.id=t.table_id
   where i.kitchen_status in ('queued','preparing') and (p_branch is null or t.branch_id=p_branch)
    and (p_after_time is null or (i.added_at,i.id)>(p_after_time,p_after_id))
   order by i.added_at,i.id limit 51
  )
  select jsonb_build_object(
   'branches',coalesce((select jsonb_agg(to_jsonb(b) order by b.name,b.id) from allowed_branches b),'[]'::jsonb),
   'orders',coalesce((select jsonb_agg(to_jsonb(p) order by p.added_at,p.id)
    from (select * from page order by added_at,id limit 50) p),'[]'::jsonb),
   'has_more',(select count(*)>50 from page))
 );
end $$;
revoke all on function public.pronto_kitchen_queue(uuid,uuid,timestamptz,uuid) from public,anon,authenticated;
grant execute on function public.pronto_kitchen_queue(uuid,uuid,timestamptz,uuid) to authenticated;

create function public.pronto_kitchen_update(p_business uuid,p_tab uuid,p_item uuid,p_status text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_branch uuid; v_previous text;
begin
 perform pronto_private.require_kitchen(p_business);
 select t.branch_id into v_branch from pronto_private.restaurant_tabs t
 where t.id=p_tab and t.business_id=p_business and t.state='open' for update;
 if not found or not pronto_private.branch_allowed(p_business,v_branch) or not exists(
  select 1 from public.pronto_branches b where b.id=v_branch and b.business_id=p_business and b.active) then
  raise exception 'kitchen_access_denied' using errcode='42501';
 end if;
 select i.kitchen_status into v_previous from pronto_private.restaurant_tab_items i
 where i.id=p_item and i.tab_id=p_tab for update;
 if not found or v_previous is null or coalesce(p_status,'') not in ('preparing','ready') then
  raise exception 'restaurant_invalid_kitchen_status' using errcode='22023';
 end if;
 if p_status<>v_previous then
  if (v_previous,p_status) not in (('queued','preparing'),('preparing','ready')) then
   raise exception 'restaurant_invalid_kitchen_status' using errcode='22023';
  end if;
  update pronto_private.restaurant_tab_items set kitchen_status=p_status,
   kitchen_updated_by=(select auth.uid()),kitchen_updated_at=now() where id=p_item;
 end if;
 return jsonb_build_object('id',p_item,'status',p_status);
end $$;
revoke all on function public.pronto_kitchen_update(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.pronto_kitchen_update(uuid,uuid,uuid,text) to authenticated;

-- Extend owner provisioning and role management without changing RPC signatures.
create or replace function pronto_private.owner_assign_staff(
 p_business uuid,p_user uuid,p_display_name text,p_role text
) returns jsonb language plpgsql volatile security definer set search_path=''
as $$
declare
 v_actor uuid:=(select auth.uid());
 v_name text:=pg_catalog.btrim(p_display_name);
begin
 if v_actor is null or p_business is null or p_user is null or
  coalesce(pronto_private.member_role(p_business),'')<>'owner' then
  raise exception 'owner_required' using errcode='42501';
 end if;
 if p_role not in ('manager','cashier','stock','finance','kitchen') or
  v_name is null or length(v_name) not between 2 and 120 or p_user=v_actor then
  raise exception 'invalid_team_member' using errcode='22023';
 end if;
 if not exists(select 1 from auth.users where id=p_user and is_anonymous=false) then
  raise exception 'unknown_auth_user' using errcode='22023';
 end if;
 if exists(select 1 from pronto_private.ubuntu_super_admins where user_id=p_user and active) then
  raise exception 'global_admin_cannot_join_shop' using errcode='22023';
 end if;
 -- Serialise membership changes for this business with commercial onboarding.
 perform 1 from public.pronto_businesses where id=p_business and status='active' for update;
 if not found then raise exception 'shop_inactive' using errcode='42501'; end if;
 if exists(select 1 from public.pronto_memberships
   where business_id=p_business and user_id=p_user and role='owner' and active) then
  raise exception 'cannot_modify_owner' using errcode='42501';
 end if;
 if p_role='kitchen' and exists(select 1 from public.pronto_businesses
  where id=p_business and business_type='pharmacy') then
  raise exception 'kitchen_access_denied' using errcode='42501';
 end if;
 if p_role='kitchen' and exists(select 1 from public.pronto_cash_sessions
  where business_id=p_business and operator_id=p_user and status='open') then
  raise exception 'kitchen_close_cash_first' using errcode='22023';
 end if;
 insert into public.pronto_profiles(user_id,display_name)
  values(p_user,v_name)
  on conflict(user_id) do update set display_name=excluded.display_name,updated_at=now();
 insert into public.pronto_memberships(business_id,user_id,role,active)
  values(p_business,p_user,p_role,true)
  on conflict(business_id,user_id) do update set role=excluded.role,active=true;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
  values(p_business,v_actor,'team.staff_assigned',
   pg_catalog.jsonb_build_object('user_id',p_user,'role',p_role));
 return pg_catalog.jsonb_build_object('business_id',p_business,'user_id',p_user,'role',p_role);
end;
$$;

create or replace function pronto_private.owner_staff_action(p_action text,p_data jsonb)
returns jsonb language plpgsql volatile security definer set search_path=''
as $$
declare
 v_actor uuid:=(select auth.uid());
 v_business uuid;
 v_target uuid;
 v_old record;
 v_new_role text;
 v_new_active boolean;
 v_changed boolean;
 v_result jsonb;
begin
 if v_actor is null or p_data is null or pg_catalog.jsonb_typeof(p_data)<>'object'
  or pg_catalog.pg_column_size(p_data)>4096 then raise exception 'invalid_request' using errcode='22023';end if;
 v_business:=nullif(p_data->>'business_id','')::uuid;
 v_target:=nullif(p_data->>'user_id','')::uuid;
 if v_business is null or v_target is null or v_target=v_actor or
  coalesce(pronto_private.member_role(v_business),'')<>'owner' then
  raise exception 'owner_required' using errcode='42501';end if;
 if p_action not in('role_change','suspend','reactivate') then
  raise exception 'invalid_staff_action' using errcode='22023';end if;
 select role,active into v_old from public.pronto_memberships
  where business_id=v_business and user_id=v_target for update;
 if not found then raise exception 'staff_not_found' using errcode='22023';end if;
 if v_old.role='owner' then raise exception 'cannot_modify_owner' using errcode='42501';end if;
 if exists(select 1 from pronto_private.ubuntu_super_admins
  where user_id=v_target and active) then
  raise exception 'cannot_modify_global_admin' using errcode='42501';end if;
 v_new_role:=v_old.role;
 v_new_active:=v_old.active;
 if p_action='role_change' then
  v_new_role:=p_data->>'role';
  if v_new_role not in('manager','cashier','stock','finance','kitchen') or v_new_role is null then
   raise exception 'invalid_staff_role' using errcode='22023';end if;
  if v_new_role='kitchen' and exists(select 1 from public.pronto_businesses
   where id=v_business and business_type='pharmacy') then
   raise exception 'kitchen_access_denied' using errcode='42501';
  end if;
  if v_new_role='kitchen' and v_old.role<>'kitchen' and exists(select 1 from public.pronto_cash_sessions
    where business_id=v_business and operator_id=v_target and status='open') then
   raise exception 'kitchen_close_cash_first' using errcode='22023';
  end if;
 elsif p_action='suspend' then
  v_new_active:=false;
 else
  v_new_active:=true;
 end if;
 v_changed:=(v_new_role is distinct from v_old.role or v_new_active is distinct from v_old.active);
 if v_changed then
  update public.pronto_memberships set role=v_new_role,active=v_new_active
   where business_id=v_business and user_id=v_target;
 end if;
 v_result:=pg_catalog.jsonb_build_object('user_id',v_target,'role',v_new_role,
  'active',v_new_active,'changed',v_changed);
 if v_changed then
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(v_business,v_actor,'team.'||p_action,
    v_result||pg_catalog.jsonb_build_object('old_role',v_old.role,'old_active',v_old.active));
 end if;
 return v_result;
end $$;

create or replace function pronto_private.owner_set_staff_branches(p_business uuid,p_user uuid,p_branches uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_before uuid[]; v_branches uuid[]; v_role text;
begin
 if coalesce(pronto_private.member_role(p_business),'')<>'owner' then
  raise exception 'owner_required' using errcode='42501';
 end if;
 select m.allowed_branch_ids,m.role into v_before,v_role from public.pronto_memberships m
 where m.business_id=p_business and m.user_id=p_user and m.role<>'owner' for update;
 if not found then raise exception 'staff_not_found' using errcode='22023'; end if;
 if p_branches is not null then
  if cardinality(p_branches)<1 or cardinality(p_branches)> (case when v_role='kitchen' then 500 else 40 end) or
   exists(select 1 from unnest(p_branches) as x(id) where not exists(
    select 1 from public.pronto_branches b where b.id=x.id and b.business_id=p_business and b.active
   )) then raise exception 'invalid_staff_branches' using errcode='22023'; end if;
  select array_agg(distinct x.id order by x.id) into v_branches from unnest(p_branches) as x(id);
  if exists(select 1 from public.pronto_cash_sessions s where s.business_id=p_business
   and s.operator_id=p_user and s.status='open' and not (s.branch_id=any(v_branches))) then
   raise exception 'staff_branch_cash_open' using errcode='22023';
  end if;
 end if;
 if v_before is distinct from v_branches then
  update public.pronto_memberships set allowed_branch_ids=v_branches
   where business_id=p_business and user_id=p_user;
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
  values(p_business,(select auth.uid()),'team.staff_branches_changed',
   jsonb_build_object('user_id',p_user,'previous_branch_ids',v_before,'branch_ids',v_branches));
 end if;
 return jsonb_build_object('user_id',p_user,'branch_ids',v_branches);
end $$;
