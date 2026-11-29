create index shift_pending_receipts_by_branch
 on pronto_private.shift_handovers(business_id,branch_id,submitted_at desc,session_id desc)
 where received_at is null;

create index cash_pending_closures_by_branch
 on public.pronto_cash_sessions(business_id,branch_id,close_requested_at desc,id desc)
 where status='open' and close_requested_at is not null;

-- Mirror the handover and cash action permissions. The list contains no financial amounts.
create function pronto_private.cash_shift_notices(
 p_business uuid,p_branch uuid,p_kind text,p_page integer,p_session uuid
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 v_role text:=pronto_private.shift_handover_role(p_business,p_branch);
 v_actor uuid:=(select auth.uid());
 v_detail jsonb;
begin
 if p_kind is null or p_kind not in ('cash','shift') or p_page is null or p_page not between 0 and 214748364 then
  raise exception 'cash_notice_filter_invalid' using errcode='22023';
 end if;

 if p_session is not null and p_kind='shift' then
  select jsonb_build_object(
   'session_id',h.session_id,'terminal',h.terminal,'outgoing_id',h.outgoing_id,
   'outgoing_name',coalesce(o.display_name,'Operador'),'submitted_at',h.submitted_at,
   'incoming_id',h.incoming_id,'incoming_name',i.display_name,'received_at',h.received_at,
   'receipt_issue',h.receipt_issue,'stock_counts',h.stock_counts,
   'expected_cash_cents',case when v_role in ('owner','manager') then h.expected_cash_cents end,
   'counted_cash_cents',case when v_role in ('owner','manager') then h.counted_cash_cents end)
  into v_detail
  from pronto_private.shift_handovers h
  left join public.pronto_profiles o on o.user_id=h.outgoing_id
  left join public.pronto_profiles i on i.user_id=h.incoming_id
  where h.session_id=p_session and h.business_id=p_business and h.branch_id=p_branch
   and h.outgoing_id<>v_actor
   and (h.received_at is null or h.incoming_id=v_actor or v_role in ('owner','manager'));
 elsif p_session is not null then
  select jsonb_build_object(
   'id',s.id,'terminal',s.device_id,'operator',coalesce(p.display_name,'Operador'),
   'operator_id',s.operator_id,'requested_at',s.close_requested_at,
   'status',case when s.status='closed' then 'closed'
    when s.blocked_at is not null then 'blocked' else 'pending' end)
  into v_detail
  from public.pronto_cash_sessions s left join public.pronto_profiles p on p.user_id=s.operator_id
  where s.id=p_session and s.business_id=p_business and s.branch_id=p_branch
   and s.close_requested_at is not null and (s.operator_id=v_actor or v_role='owner');
 end if;

 return (
  with pending as not materialized (
   select h.session_id as id,h.terminal,h.outgoing_id as operator_id,h.submitted_at as at
   from pronto_private.shift_handovers h
   where p_kind='shift' and h.business_id=p_business and h.branch_id=p_branch
    and h.received_at is null and h.outgoing_id<>v_actor
   union all
   select s.id,s.device_id,s.operator_id,s.close_requested_at
   from public.pronto_cash_sessions s
   where p_kind='cash' and s.business_id=p_business and s.branch_id=p_branch
    and s.status='open' and s.close_requested_at is not null
    and (v_role='owner' or (s.operator_id=v_actor and s.blocked_at is null))
  ), page as materialized (
   select * from pending order by at desc,id desc limit 10 offset p_page*10
  )
  select jsonb_build_object(
   'total',(select count(*) from pending),
   'page',p_page,
   'items',coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'terminal',n.terminal,
    'operator',coalesce(p.display_name,'Operador'),'at',n.at) order by n.at desc,n.id desc)
    from page n left join public.pronto_profiles p on p.user_id=n.operator_id),'[]'::jsonb),
   'detail',v_detail)
 );
end $$;
revoke all on function pronto_private.cash_shift_notices(uuid,uuid,text,integer,uuid)
 from public,anon,authenticated;

create function public.pronto_cash_shift_notices(
 p_business uuid,p_branch uuid,p_kind text,p_page integer,p_session uuid
) returns jsonb language sql stable security definer set search_path='' as $$
 select pronto_private.cash_shift_notices(p_business,p_branch,p_kind,p_page,p_session)
$$;
revoke all on function public.pronto_cash_shift_notices(uuid,uuid,text,integer,uuid)
 from public,anon,authenticated;
grant execute on function public.pronto_cash_shift_notices(uuid,uuid,text,integer,uuid) to authenticated;
