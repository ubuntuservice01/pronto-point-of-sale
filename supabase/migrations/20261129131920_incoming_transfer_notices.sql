-- Read the source of truth directly, independently of the recent movements limit.
create index pronto_pending_transfers_by_destination
 on public.pronto_stock_transfers(business_id,target_branch_id,created_at desc,id desc)
 where status='in_transit';

create function pronto_private.incoming_transfer_notices(p_business uuid,p_branch uuid,p_page integer,p_transfer uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_role text:=pronto_private.member_role(p_business);
begin
 if coalesce(v_role,'') not in ('owner','manager','stock') or not exists (
  select 1 from public.pronto_branches b
  where b.business_id=p_business and b.id=p_branch and b.active
   and pronto_private.branch_allowed(p_business,b.id)
 ) then
  raise exception 'incoming_transfer_access_denied' using errcode='42501';
 end if;
 if p_page is null or p_page not between 0 and 214748364 then
  raise exception 'incoming_transfer_page_invalid' using errcode='22023';
 end if;
 return (
  with pending as not materialized (
   select t.id,t.source_branch_id,t.created_at
   from public.pronto_stock_transfers t
   where t.business_id=p_business and t.target_branch_id=p_branch and t.status='in_transit'
  ), page as materialized (
   select * from pending order by created_at desc,id desc limit 10 offset p_page*10
  )
  select jsonb_build_object(
   'total',(select count(*) from pending),
   'page',p_page,
   'items',coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'created_at',n.created_at,
    'source_name',b.name) order by n.created_at desc,n.id desc)
    from page n left join public.pronto_branches b on b.business_id=p_business and b.id=n.source_branch_id
     and pronto_private.branch_allowed(p_business,b.id)),'[]'::jsonb),
   'detail',(select jsonb_build_object('id',t.id,'source_branch_id',t.source_branch_id,
    'target_branch_id',t.target_branch_id,'status',t.status,'reason',t.reason,
    'created_at',t.created_at,'received_at',t.received_at,'lines',coalesce((
     select jsonb_agg(jsonb_build_object('product_id',l.source_product_id,'product_name',p.name,
      'product_code',p.code,'quantity',l.quantity,'lot_number',l.lot_number) order by p.name,l.id)
     from public.pronto_stock_transfer_lines l
     join public.pronto_products p on p.id=l.source_product_id and p.business_id=p_business
     where l.transfer_id=t.id and l.business_id=p_business
    ),'[]'::jsonb))
    from public.pronto_stock_transfers t where t.id=p_transfer and t.business_id=p_business and t.target_branch_id=p_branch)
  )
 );
end $$;
revoke all on function pronto_private.incoming_transfer_notices(uuid,uuid,integer,uuid)
 from public,anon,authenticated;

create function public.pronto_incoming_transfer_notices(p_business uuid,p_branch uuid,p_page integer,p_transfer uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select pronto_private.incoming_transfer_notices(p_business,p_branch,p_page,p_transfer)
$$;
revoke all on function public.pronto_incoming_transfer_notices(uuid,uuid,integer,uuid)
 from public,anon,authenticated;
grant execute on function public.pronto_incoming_transfer_notices(uuid,uuid,integer,uuid) to authenticated;
