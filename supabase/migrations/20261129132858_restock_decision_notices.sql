create index restock_pending_decisions_by_source
 on pronto_private.restock_requests(business_id,source_branch_id,created_at desc,id desc)
 where transfer_id is null and rejected_by is null;

create function pronto_private.restock_decision_notices(p_business uuid,p_branch uuid,p_page integer,p_request uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if pronto_private.restock_role(p_business,p_branch) not in ('owner','manager','stock') then
  raise exception 'restock_management_required' using errcode='42501';
 end if;
 if p_page is null or p_page not between 0 and 214748364 then
  raise exception 'restock_notice_page_invalid' using errcode='22023';
 end if;
 return (
  with pending as not materialized (
   select q.id,q.target_branch_id,q.product_name,q.quantity,q.unit,q.created_at
   from pronto_private.restock_requests q
   where q.business_id=p_business and q.source_branch_id=p_branch
    and q.transfer_id is null and q.rejected_by is null
  ), page as materialized (
   select * from pending order by created_at desc,id desc limit 10 offset p_page*10
  )
  select jsonb_build_object(
   'total',(select count(*) from pending),
   'page',p_page,
   'items',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'target_name',b.name,
    'product_name',q.product_name,'quantity',q.quantity,'unit',q.unit,'created_at',q.created_at)
    order by q.created_at desc,q.id desc)
    from page q join public.pronto_branches b on b.id=q.target_branch_id and b.business_id=p_business
   ),'[]'::jsonb),
   'detail',(select jsonb_build_object(
    'id',q.id,'source_name',s.name,'target_name',t.name,'product_name',q.product_name,
    'quantity',q.quantity,'unit',q.unit,'created_at',q.created_at,
    'status',case when q.rejected_by is not null then 'rejected' else coalesce(m.status,'pending') end,
    'rejection_reason',q.rejection_reason,'transfer_id',q.transfer_id,
    'can_dispatch',t.active and pronto_private.branch_allowed(p_business,q.target_branch_id),
    'can_reject',true)
    from pronto_private.restock_requests q
    join public.pronto_branches s on s.id=q.source_branch_id and s.business_id=q.business_id
    join public.pronto_branches t on t.id=q.target_branch_id and t.business_id=q.business_id
    left join public.pronto_stock_transfers m on m.id=q.transfer_id and m.business_id=q.business_id
    where q.id=p_request and q.business_id=p_business and q.source_branch_id=p_branch)
  )
 );
end $$;
revoke all on function pronto_private.restock_decision_notices(uuid,uuid,integer,uuid)
 from public,anon,authenticated;

create function public.pronto_restock_decision_notices(p_business uuid,p_branch uuid,p_page integer,p_request uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select pronto_private.restock_decision_notices(p_business,p_branch,p_page,p_request)
$$;
revoke all on function public.pronto_restock_decision_notices(uuid,uuid,integer,uuid)
 from public,anon,authenticated;
grant execute on function public.pronto_restock_decision_notices(uuid,uuid,integer,uuid) to authenticated;
