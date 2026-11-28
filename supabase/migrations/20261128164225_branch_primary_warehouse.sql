-- Existing branches retain their catalogues, stock, permissions and transfer history.
alter table public.pronto_branches
 add column location_type text check(location_type in ('warehouse','counter')),
 add column primary_warehouse_id uuid,
 add constraint pronto_branch_warehouse_scope foreign key(business_id,primary_warehouse_id)
  references public.pronto_branches(business_id,id),
 add constraint pronto_branch_warehouse_counter check(primary_warehouse_id is null or
  (location_type is not distinct from 'counter' and id<>primary_warehouse_id));
create index pronto_branches_by_warehouse on public.pronto_branches(business_id,primary_warehouse_id)
 where primary_warehouse_id is not null;

create function pronto_private.validate_primary_warehouse()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if (not new.active or new.location_type is distinct from 'warehouse')
   and old.location_type='warehouse' and exists(select 1 from public.pronto_branches b
    where b.business_id=old.business_id and b.primary_warehouse_id=old.id) then
   raise exception 'warehouse_has_counters' using errcode='22023';
  end if;
 end if;
 if new.primary_warehouse_id is not null then
  perform 1 from public.pronto_branches b
   where b.business_id=new.business_id and b.id=new.primary_warehouse_id
    and b.location_type='warehouse' and b.active for share;
  if not found then raise exception 'warehouse_unavailable' using errcode='22023'; end if;
 end if;
 return new;
end $$;
revoke all on function pronto_private.validate_primary_warehouse() from public,anon,authenticated;
create trigger pronto_validate_primary_warehouse
 before insert or update of location_type,primary_warehouse_id,active on public.pronto_branches
 for each row execute function pronto_private.validate_primary_warehouse();

create function pronto_private.configure_branch_location(p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_business uuid:=(p_data->>'business_id')::uuid;
 v_branch uuid:=(p_data->>'branch_id')::uuid;
 v_type text:=nullif(p_data->>'location_type','');
 v_warehouse uuid:=nullif(p_data->>'primary_warehouse_id','')::uuid;
 v_result jsonb;
begin
 if coalesce(pronto_private.member_role(v_business),'')<>'owner' then
  raise exception 'owner_required' using errcode='42501';
 end if;
 if v_branch is null or (v_type is not null and v_type not in ('warehouse','counter'))
  or (v_warehouse is not null and (v_type is distinct from 'counter' or v_branch=v_warehouse)) then
  raise exception 'invalid_branch_location' using errcode='22023';
 end if;
 update public.pronto_branches set location_type=v_type,primary_warehouse_id=v_warehouse
 where business_id=v_business and id=v_branch;
 if not found then raise exception 'branch_not_found' using errcode='22023'; end if;
 v_result:=jsonb_build_object('branch_id',v_branch,'location_type',v_type,'primary_warehouse_id',v_warehouse);
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(v_business,(select auth.uid()),'branch.configure_location',v_result);
 return v_result;
end $$;
revoke all on function pronto_private.configure_branch_location(jsonb) from public,anon,authenticated;
grant execute on function pronto_private.configure_branch_location(jsonb) to authenticated;

create or replace function public.pronto_manage_branch(p_action text,p_data jsonb)
returns jsonb language plpgsql volatile security invoker set search_path='' as $$
declare v_result jsonb;
begin
 if p_action='configure_location' then return pronto_private.configure_branch_location(p_data); end if;
 v_result:=pronto_private.manage_branch(p_action,p_data);
 if p_action='list' then
  return jsonb_set(v_result,'{branches}',coalesce((
   select jsonb_agg(s.item||jsonb_build_object('location_type',b.location_type,
    'primary_warehouse_id',b.primary_warehouse_id) order by s.position)
   from jsonb_array_elements(v_result->'branches') with ordinality as s(item,position)
   join public.pronto_branches b on b.id=(s.item->>'id')::uuid
    and b.business_id=(p_data->>'business_id')::uuid
  ),'[]'::jsonb));
 end if;
 return v_result;
end $$;

-- Enforce the configured source for new requests, including older clients.
-- Existing requests retain the source at which they were originally placed.
create function pronto_private.enforce_restock_warehouse()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_warehouse uuid;
begin
 select primary_warehouse_id into v_warehouse from public.pronto_branches
  where business_id=new.business_id and id=new.target_branch_id and active for share;
 if not found then raise exception 'restock_access_denied' using errcode='42501'; end if;
 if v_warehouse is not null and v_warehouse<>new.source_branch_id then
  raise exception 'restock_primary_warehouse_required' using errcode='22023';
 end if;
 return new;
end $$;
revoke all on function pronto_private.enforce_restock_warehouse() from public,anon,authenticated;
create trigger pronto_enforce_restock_warehouse before insert on pronto_private.restock_requests
 for each row execute function pronto_private.enforce_restock_warehouse();

create or replace function public.pronto_restock_snapshot(p_business uuid,p_branch uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 v_role text:=pronto_private.restock_role(p_business,p_branch);
 v_actor uuid:=(select auth.uid());
 v_warehouse uuid;
begin
 select primary_warehouse_id into v_warehouse from public.pronto_branches
  where business_id=p_business and id=p_branch;
 return jsonb_build_object(
  'primary_source_id',v_warehouse,
  'sources',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'name',b.name) order by b.name,b.id)
   from public.pronto_branches b where b.business_id=p_business and b.active and b.id<>p_branch
    and (v_warehouse is null or b.id=v_warehouse)),'[]'::jsonb),
  'requests',coalesce((select jsonb_agg(to_jsonb(r) order by (r.status='pending') desc,r.created_at desc,r.id desc)
   from (
    select q.id,s.name as source_name,t.name as target_name,q.product_name,q.quantity,q.unit,q.created_at,
     case when q.rejected_by is not null then 'rejected' else coalesce(m.status,'pending') end as status,
     q.rejection_reason,q.transfer_id,
     q.source_branch_id=p_branch and v_role in ('owner','manager','stock') and
      pronto_private.branch_allowed(p_business,q.target_branch_id) as can_dispatch,
     q.source_branch_id=p_branch and v_role in ('owner','manager','stock') as can_reject
    from pronto_private.restock_requests q
    join public.pronto_branches s on s.id=q.source_branch_id and s.business_id=q.business_id
    join public.pronto_branches t on t.id=q.target_branch_id and t.business_id=q.business_id
    left join public.pronto_stock_transfers m on m.id=q.transfer_id and m.business_id=q.business_id
    where q.business_id=p_business and (
     (q.target_branch_id=p_branch and (v_role<>'cashier' or q.requested_by=v_actor))
     or (q.source_branch_id=p_branch and v_role in ('owner','manager','stock')))
    order by (q.transfer_id is null and q.rejected_by is null) desc,q.created_at desc,q.id desc limit 100
   ) r),'[]'::jsonb));
end $$;
revoke all on function public.pronto_restock_snapshot(uuid,uuid) from public,anon,authenticated;
grant execute on function public.pronto_restock_snapshot(uuid,uuid) to authenticated;
