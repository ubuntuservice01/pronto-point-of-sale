-- Phase 02: additive restaurant premium entitlement, no legacy POS changes.
create table pronto_private.restaurant_entitlements (
 business_id uuid not null, branch_id uuid not null,
 status text not null check(status in ('active','inactive','suspended')),
 modality text not null check(modality in ('commercial','demo')),
 starts_at timestamptz not null, ends_at timestamptz not null check(ends_at>starts_at),
 revision integer not null check(revision>0), updated_by uuid not null references auth.users(id),
 updated_at timestamptz not null default now(),
 primary key(business_id,branch_id),
 foreign key(business_id,branch_id) references public.pronto_branches(business_id,id)
);
create table pronto_private.restaurant_entitlement_history (
 id bigint generated always as identity primary key,
 business_id uuid not null, branch_id uuid not null, actor_id uuid not null references auth.users(id),
 changed_at timestamptz not null default now(), reason text not null check(length(reason) between 3 and 500),
 previous_state jsonb, new_state jsonb not null,
 foreign key(business_id,branch_id) references pronto_private.restaurant_entitlements(business_id,branch_id)
);
alter table pronto_private.restaurant_entitlements enable row level security;
alter table pronto_private.restaurant_entitlement_history enable row level security;
revoke all on pronto_private.restaurant_entitlements,pronto_private.restaurant_entitlement_history from public,anon,authenticated;
create index restaurant_entitlement_history_scope on pronto_private.restaurant_entitlement_history(business_id,branch_id,id desc);

create function pronto_private.restaurant_premium_state(p_business uuid,p_branch uuid)
returns text language sql stable security definer set search_path='' as $$
 select coalesce((select case
 when b.business_type<>'restaurant' or b.status<>'active' or not f.active then 'inactive'
 when e.status='suspended' then 'suspended'
 when e.status='inactive' then 'inactive'
 when e.ends_at<=now() then 'expired'
 when e.starts_at>now() or not exists(select 1 from public.pronto_subscriptions s where s.business_id=b.id and not s.cancelled and s.expires_at>now()) then 'inactive'
 when e.modality='demo' then 'demo'
 else 'active' end
 from pronto_private.restaurant_entitlements e join public.pronto_businesses b on b.id=e.business_id
 join public.pronto_branches f on f.business_id=e.business_id and f.id=e.branch_id
 where e.business_id=p_business and e.branch_id=p_branch),'inactive')
$$;
revoke all on function pronto_private.restaurant_premium_state(uuid,uuid) from public,anon,authenticated;

-- Future premium operations must call this inside their transaction; demo never authorizes real orders.
create function pronto_private.require_restaurant_premium(p_business uuid,p_branch uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if pronto_private.restaurant_premium_state(p_business,p_branch)<>'active' then
 raise exception 'restaurant_premium_required' using errcode='42501'; end if;
end $$;
revoke all on function pronto_private.require_restaurant_premium(uuid,uuid) from public,anon,authenticated;

create function public.pronto_restaurant_premium_status(p_business uuid,p_branch uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not pronto_private.branch_allowed(p_business,p_branch) then
 raise exception 'restaurant_access_denied' using errcode='42501'; end if;
 return jsonb_build_object('status',pronto_private.restaurant_premium_state(p_business,p_branch),
 'eligible',exists(select 1 from public.pronto_businesses b join public.pronto_branches f on f.business_id=b.id where b.id=p_business and f.id=p_branch and b.business_type='restaurant' and f.active));
end $$;
revoke all on function public.pronto_restaurant_premium_status(uuid,uuid) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_premium_status(uuid,uuid) to authenticated;

create function public.pronto_admin_restaurant_premium()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not pronto_private.is_ubuntu_super_admin() then raise exception 'admin_required' using errcode='42501'; end if;
 return jsonb_build_object('branches',coalesce((select jsonb_agg(jsonb_build_object(
 'business_id',b.id,'business_name',b.name,'branch_id',f.id,'branch_name',f.name,
 'status',pronto_private.restaurant_premium_state(b.id,f.id),'modality',e.modality,
 'starts_at',e.starts_at,'ends_at',e.ends_at,'revision',coalesce(e.revision,0),
 'eligible',b.business_type='restaurant' and b.status='active' and f.active)
 order by b.name,f.name) from public.pronto_businesses b join public.pronto_branches f on f.business_id=b.id
 left join pronto_private.restaurant_entitlements e on e.business_id=b.id and e.branch_id=f.id
 where b.business_type='restaurant' or e.business_id is not null),'[]'::jsonb),
 'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.id desc) from
 (select * from pronto_private.restaurant_entitlement_history order by id desc limit 100) h),'[]'::jsonb));
end $$;
revoke all on function public.pronto_admin_restaurant_premium() from public,anon,authenticated;
grant execute on function public.pronto_admin_restaurant_premium() to authenticated;

create function public.pronto_admin_set_restaurant_premium(p_business uuid,p_branch uuid,p_action text,p_days integer,p_reason text,p_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare old_state pronto_private.restaurant_entitlements%rowtype; new_state pronto_private.restaurant_entitlements%rowtype;
begin
 if not pronto_private.is_ubuntu_super_admin() then raise exception 'admin_required' using errcode='42501'; end if;
 if p_business is null or p_branch is null or p_revision is null or p_revision<0 or p_action is null or
 p_action not in ('activate','demo','suspend','deactivate') or p_reason is null or length(btrim(p_reason)) not between 3 and 500
 or (p_action in ('activate','demo') and (p_days is null or p_days not between 1 and 3650)) then
 raise exception 'premium_invalid' using errcode='22023'; end if;
 perform 1 from public.pronto_branches f join public.pronto_businesses b on b.id=f.business_id
 where f.id=p_branch and f.business_id=p_business and (p_action in ('suspend','deactivate') or (b.business_type='restaurant' and b.status='active' and f.active)) for update of f;
 if not found then raise exception 'premium_ineligible' using errcode='42501'; end if;
 select * into old_state from pronto_private.restaurant_entitlements where business_id=p_business and branch_id=p_branch for update;
 if coalesce(old_state.revision,0)<>p_revision then raise exception 'premium_conflict' using errcode='40001'; end if;
 if p_action in ('suspend','deactivate') then
 if old_state.revision is null then raise exception 'premium_invalid' using errcode='22023'; end if;
 update pronto_private.restaurant_entitlements set status=case when p_action='suspend' then 'suspended' else 'inactive' end,
 revision=revision+1,updated_by=auth.uid(),updated_at=now()
 where business_id=p_business and branch_id=p_branch returning * into new_state;
 else
 insert into pronto_private.restaurant_entitlements(business_id,branch_id,status,modality,starts_at,ends_at,revision,updated_by)
 values(p_business,p_branch,'active',case when p_action='demo' then 'demo' else 'commercial' end,now(),now()+make_interval(days=>p_days),1,auth.uid())
 on conflict(business_id,branch_id) do update set status='active',modality=excluded.modality,starts_at=excluded.starts_at,
 ends_at=excluded.ends_at,revision=restaurant_entitlements.revision+1,updated_by=auth.uid(),updated_at=now() returning * into new_state;
 end if;
 insert into pronto_private.restaurant_entitlement_history(business_id,branch_id,actor_id,reason,previous_state,new_state)
 values(p_business,p_branch,auth.uid(),btrim(p_reason),case when old_state.revision is null then null else to_jsonb(old_state) end,to_jsonb(new_state));
 return jsonb_build_object('revision',new_state.revision,'status',pronto_private.restaurant_premium_state(p_business,p_branch));
end $$;
revoke all on function public.pronto_admin_set_restaurant_premium(uuid,uuid,text,integer,text,integer) from public,anon,authenticated;
grant execute on function public.pronto_admin_set_restaurant_premium(uuid,uuid,text,integer,text,integer) to authenticated;
