-- Read the same minimum configured on each product. Only the current branch's
-- stock is exposed, and active requests from other operators expose their status alone.
create index if not exists restock_by_target_product_active
 on pronto_private.restock_requests(business_id,target_branch_id,product_id,created_at desc)
 where rejected_by is null;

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
  'low_stock',coalesce((select jsonb_agg(jsonb_build_object(
   'id',p.id,'name',p.name,'code',p.code,'unit',p.unit,'stock',p.stock,'min_stock',p.min_stock,
   'request_status',current_request.status) order by p.stock-p.min_stock,p.name,p.id)
   from (select i.id,i.name,i.code,i.unit,i.stock,i.min_stock from public.pronto_products i
    where i.business_id=p_business and i.branch_id=p_branch and i.active
     and i.min_stock>0 and i.stock<i.min_stock
    order by i.stock-i.min_stock,i.name,i.id limit 101) p
   left join lateral (
    select case when q.transfer_id is null then 'pending' else 'in_transit' end as status
    from pronto_private.restock_requests q
    left join public.pronto_stock_transfers m on m.id=q.transfer_id and m.business_id=q.business_id
    where q.business_id=p_business and q.target_branch_id=p_branch and q.product_id=p.id
     and q.rejected_by is null and (q.transfer_id is null or m.status='in_transit')
    order by (q.transfer_id is not null) desc,q.created_at desc,q.id desc limit 1
   ) current_request on true),'[]'::jsonb),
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
