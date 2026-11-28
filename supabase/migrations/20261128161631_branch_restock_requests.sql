-- Requests are separate from stock movements. Approval dispatches through the
-- existing transfer transaction, and receipt remains in the transfer workflow.
create table pronto_private.restock_requests (
 id uuid primary key,
 business_id uuid not null,
 source_branch_id uuid not null,
 target_branch_id uuid not null,
 product_id uuid not null,
 product_name text not null,
 quantity numeric(16,3) not null check(quantity>0 and quantity<=1000000),
 unit text not null,
 requested_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 transfer_id uuid unique references public.pronto_stock_transfers(id),
 rejected_by uuid references auth.users(id),
 rejection_reason text,
 foreign key (business_id,source_branch_id) references public.pronto_branches(business_id,id),
 foreign key (business_id,target_branch_id) references public.pronto_branches(business_id,id),
 check (source_branch_id<>target_branch_id),
 check (transfer_id is null or rejected_by is null),
 check ((rejected_by is null)=(rejection_reason is null))
);
create index restock_by_source on pronto_private.restock_requests(business_id,source_branch_id,created_at desc);
create index restock_by_target on pronto_private.restock_requests(business_id,target_branch_id,created_at desc);
alter table pronto_private.restock_requests enable row level security;
revoke all on pronto_private.restock_requests from public,anon,authenticated;

create function pronto_private.restock_role(p_business uuid,p_branch uuid)
returns text language plpgsql stable security definer set search_path='' as $$
declare v_role text:=pronto_private.member_role(p_business);
begin
 if coalesce(v_role,'') not in ('owner','manager','stock','cashier')
  or not pronto_private.branch_allowed(p_business,p_branch)
  or not exists(select 1 from public.pronto_branches
   where business_id=p_business and id=p_branch and active) then
  raise exception 'restock_access_denied' using errcode='42501';
 end if;
 return v_role;
end $$;
revoke all on function pronto_private.restock_role(uuid,uuid) from public,anon,authenticated;

create function public.pronto_restock_snapshot(p_business uuid,p_branch uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 v_role text:=pronto_private.restock_role(p_business,p_branch);
 v_actor uuid:=(select auth.uid());
begin
 return jsonb_build_object(
  'sources',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'name',b.name) order by b.name,b.id)
   from public.pronto_branches b where b.business_id=p_business and b.active and b.id<>p_branch),'[]'::jsonb),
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

create function public.pronto_restock_action(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_actor uuid:=(select auth.uid());
 v_business uuid; v_branch uuid; v_source uuid; v_id uuid;
 v_product_id uuid; v_origin_product uuid; v_qty numeric; v_reason text; v_role text;
 v_product public.pronto_products%rowtype;
 v_request pronto_private.restock_requests%rowtype;
 v_transfer uuid; v_result jsonb;
begin
 if jsonb_typeof(p_data) is distinct from 'object' or pg_column_size(p_data)>4096 then
  raise exception 'restock_invalid_request' using errcode='22023';
 end if;
 v_business:=(p_data->>'business_id')::uuid;
 v_branch:=(p_data->>'branch_id')::uuid;
 v_role:=pronto_private.restock_role(v_business,v_branch);
 v_id:=(p_data->>'request_id')::uuid;
 if v_id is null then raise exception 'restock_invalid_request' using errcode='22023'; end if;

 if p_action='request' then
  v_source:=(p_data->>'source_branch_id')::uuid;
  v_product_id:=(p_data->>'product_id')::uuid;
  if coalesce(p_data->>'quantity','') !~ '^[0-9]{1,7}(\.[0-9]{1,3})?$' then
   raise exception 'restock_invalid_quantity' using errcode='22023';
  end if;
  v_qty:=(p_data->>'quantity')::numeric;
  perform pg_advisory_xact_lock(hashtextextended('restock:'||v_id::text,0));
  select * into v_request from pronto_private.restock_requests where id=v_id;
  if found then
   if v_request.business_id<>v_business or v_request.target_branch_id<>v_branch
    or v_request.requested_by<>v_actor or v_request.source_branch_id is distinct from v_source
    or v_request.product_id is distinct from v_product_id or v_request.quantity<>v_qty then
    raise exception 'restock_reference_conflict' using errcode='22023';
   end if;
   return jsonb_build_object('request_id',v_id,'state','recorded');
  end if;

  if not exists(select 1 from public.pronto_branches b
   where b.business_id=v_business and b.id=v_source and b.id<>v_branch and b.active) then
   raise exception 'restock_invalid_source' using errcode='22023';
  end if;
  select * into v_product from public.pronto_products p
   where p.business_id=v_business and p.branch_id=v_branch and p.id=v_product_id and p.active;
  if not found then raise exception 'restock_product_unavailable' using errcode='22023'; end if;
  if v_qty<=0 or v_qty>1000000 or (v_product.unit in('un','caixa','pacote','saco','rolo','par','conjunto')
   and v_qty<>trunc(v_qty)) then
   raise exception 'restock_invalid_quantity' using errcode='22023';
  end if;
  insert into pronto_private.restock_requests
   (id,business_id,source_branch_id,target_branch_id,product_id,product_name,quantity,unit,requested_by)
  values(v_id,v_business,v_source,v_branch,v_product_id,v_product.name,v_qty,v_product.unit,v_actor);
  v_result:=jsonb_build_object('request_id',v_id,'state','recorded');

 elsif p_action in ('dispatch','reject') then
  if v_role not in ('owner','manager','stock') then
   raise exception 'restock_management_required' using errcode='42501';
  end if;
  select * into v_request from pronto_private.restock_requests q
   where q.id=v_id and q.business_id=v_business and q.source_branch_id=v_branch for update;
  if not found then raise exception 'restock_access_denied' using errcode='42501'; end if;
  if p_action='dispatch' then
   if not pronto_private.branch_allowed(v_business,v_request.target_branch_id) then
    raise exception 'restock_destination_denied' using errcode='42501';
   end if;
   if v_request.transfer_id is not null then
    return jsonb_build_object('request_id',v_id,'state','dispatched','transfer_id',v_request.transfer_id);
   end if;
   if v_request.rejected_by is not null then raise exception 'restock_closed' using errcode='22023'; end if;
   select o.id into v_origin_product from public.pronto_products d
   join public.pronto_products o on o.business_id=d.business_id and o.branch_id=v_branch
    and lower(o.code)=lower(d.code) and o.name=d.name and o.unit=d.unit and o.category=d.category and o.active
   where d.id=v_request.product_id and d.business_id=v_business
    and d.branch_id=v_request.target_branch_id and d.active and d.unit=v_request.unit;
   if not found then raise exception 'restock_product_unavailable' using errcode='22023'; end if;
   v_result:=pronto_private.transfer_action('send',jsonb_build_object('business_id',v_business,
    'source_branch_id',v_branch,'target_branch_id',v_request.target_branch_id,'idempotency_key',v_id,
    'reason','Pedido de reposição '||v_id::text,
    'items',jsonb_build_array(jsonb_build_object('product_id',v_origin_product,'quantity',v_request.quantity))));
   v_transfer:=(v_result->>'transfer_id')::uuid;
   update pronto_private.restock_requests set transfer_id=v_transfer where id=v_id;
   v_result:=jsonb_build_object('request_id',v_id,'state','dispatched','transfer_id',v_transfer);
  else
   v_reason:=nullif(btrim(p_data->>'reason'),'');
   if v_reason is null or length(v_reason) not between 3 and 250 then
    raise exception 'restock_rejection_reason' using errcode='22023';
   end if;
   if v_request.transfer_id is not null or (v_request.rejected_by is not null and
    (v_request.rejected_by<>v_actor or v_request.rejection_reason<>v_reason)) then
    raise exception 'restock_closed' using errcode='22023';
   end if;
   if v_request.rejected_by is not null then
    return jsonb_build_object('request_id',v_id,'state','rejected');
   end if;
   update pronto_private.restock_requests set rejected_by=v_actor,rejection_reason=v_reason where id=v_id;
   v_result:=jsonb_build_object('request_id',v_id,'state','rejected');
  end if;
 else
  raise exception 'restock_invalid_action' using errcode='22023';
 end if;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(v_business,v_actor,'stock.restock_'||p_action,v_result||jsonb_build_object('branch_id',v_branch));
 return v_result;
end $$;
revoke all on function public.pronto_restock_action(text,jsonb) from public,anon,authenticated;
grant execute on function public.pronto_restock_action(text,jsonb) to authenticated;
