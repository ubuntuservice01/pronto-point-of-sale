create table pronto_private.stock_usage_incidents (
 id uuid primary key,
 business_id uuid not null,
 branch_id uuid not null,
 session_id uuid not null,
 product_id uuid not null,
 product_name text not null,
 unit text not null,
 quantity numeric(16,3) not null check(quantity>0 and quantity<=1000000),
 category text not null check(category in ('damaged','spoiled','gift','internal')),
 note text not null check(length(note) between 3 and 180),
 reported_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 reviewed_by uuid references auth.users(id),
 reviewed_at timestamptz,
 review_note text,
 foreign key(business_id,branch_id) references public.pronto_branches(business_id,id),
 foreign key(business_id,session_id) references public.pronto_cash_sessions(business_id,id),
 check ((status='pending')=(reviewed_at is null)),
 check ((status='pending')=(reviewed_by is null))
);
create index pronto_stock_usage_branch_status
 on pronto_private.stock_usage_incidents(business_id,branch_id,status,created_at desc);
alter table pronto_private.stock_usage_incidents enable row level security;
revoke all on pronto_private.stock_usage_incidents from public,anon,authenticated;

create function pronto_private.stock_usage_role(p_business uuid,p_branch uuid)
returns text language plpgsql stable security definer set search_path='' as $$
declare v_role text:=pronto_private.member_role(p_business);
begin
 if coalesce(v_role,'') not in ('owner','manager','cashier')
  or not pronto_private.branch_allowed(p_business,p_branch)
  or not exists(select 1 from public.pronto_branches b
   where b.business_id=p_business and b.id=p_branch and b.active) then
  raise exception 'stock_usage_denied' using errcode='42501';
 end if;
 return v_role;
end $$;
revoke all on function pronto_private.stock_usage_role(uuid,uuid) from public,anon,authenticated;

create function public.pronto_stock_usage_snapshot(p_business uuid,p_branch uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_role text:=pronto_private.stock_usage_role(p_business,p_branch);
begin
 return jsonb_build_object('items',coalesce((
  select jsonb_agg(to_jsonb(r) order by (r.status='pending') desc,r.created_at desc,r.id desc)
  from (
   select q.id,q.product_name,q.unit,q.quantity,q.category,q.note,q.created_at,q.status,q.review_note,
    q.session_id,s.device_id as terminal,s.opened_at as shift_opened_at,
    coalesce(p.display_name,'Operador') as reporter, reviewer.display_name as reviewer,q.reviewed_at,
    v_role in ('owner','manager') as can_review
   from pronto_private.stock_usage_incidents q
   join public.pronto_cash_sessions s on s.business_id=q.business_id and s.id=q.session_id
   left join public.pronto_profiles p on p.user_id=q.reported_by
   left join public.pronto_profiles reviewer on reviewer.user_id=q.reviewed_by
   where q.business_id=p_business and q.branch_id=p_branch
    and (v_role in ('owner','manager') or q.reported_by=(select auth.uid()))
   order by (q.status='pending') desc,q.created_at desc,q.id desc limit 100
  ) r),'[]'::jsonb));
end $$;
revoke all on function public.pronto_stock_usage_snapshot(uuid,uuid) from public,anon,authenticated;
grant execute on function public.pronto_stock_usage_snapshot(uuid,uuid) to authenticated;

create function public.pronto_stock_usage_action(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_actor uuid:=(select auth.uid()); v_business uuid; v_branch uuid; v_id uuid;
 v_product_id uuid; v_session uuid; v_role text; v_category text; v_note text;
 v_qty numeric; v_remaining numeric; v_take numeric; v_lot record;
 v_today date:=(now() at time zone 'Africa/Maputo')::date;
 v_product public.pronto_products%rowtype; v_item pronto_private.stock_usage_incidents%rowtype;
 v_state text;
begin
 if jsonb_typeof(p_data) is distinct from 'object' or pg_column_size(p_data)>4096 then
  raise exception 'stock_usage_invalid' using errcode='22023';
 end if;
 v_business:=(p_data->>'business_id')::uuid;
 v_branch:=(p_data->>'branch_id')::uuid;
 v_id:=(p_data->>'incident_id')::uuid;
 v_role:=pronto_private.stock_usage_role(v_business,v_branch);
 if v_id is null then raise exception 'stock_usage_invalid' using errcode='22023'; end if;

 if p_action='report' then
  v_product_id:=(p_data->>'product_id')::uuid;
  v_session:=(p_data->>'session_id')::uuid;
  v_category:=p_data->>'category';
  v_note:=nullif(btrim(p_data->>'note'),'');
  if coalesce(v_category,'') not in ('damaged','spoiled','gift','internal') or v_note is null
   or length(v_note) not between 3 and 180
   or coalesce(p_data->>'quantity','') !~ '^[0-9]{1,7}(\.[0-9]{1,3})?$' then
   raise exception 'stock_usage_invalid' using errcode='22023';
  end if;
  v_qty:=(p_data->>'quantity')::numeric;
  perform pg_advisory_xact_lock(hashtextextended('stock_usage:'||v_id::text,0));
  select * into v_item from pronto_private.stock_usage_incidents where id=v_id;
  if found then
   if v_item.business_id<>v_business or v_item.branch_id<>v_branch or v_item.reported_by<>v_actor
    or v_item.product_id is distinct from v_product_id or v_item.session_id is distinct from v_session
    or v_item.category<>v_category or v_item.quantity<>v_qty or v_item.note<>v_note then
    raise exception 'stock_usage_conflict' using errcode='22023';
   end if;
   return jsonb_build_object('incident_id',v_id,'status',v_item.status);
  end if;
  perform 1 from public.pronto_cash_sessions s where s.business_id=v_business and s.branch_id=v_branch
   and s.id=v_session and s.operator_id=v_actor and s.status='open'
   and s.blocked_at is null and s.close_requested_at is null for share;
  if not found then raise exception 'stock_usage_open_shift_required' using errcode='42501'; end if;
  select * into v_product from public.pronto_products p where p.business_id=v_business
   and p.branch_id=v_branch and p.id=v_product_id and p.active;
  if not found or v_qty<=0 or v_qty>1000000 or
   (v_product.unit in ('un','caixa','pacote','saco','rolo','par','conjunto') and v_qty<>trunc(v_qty)) then
   raise exception 'stock_usage_invalid' using errcode='22023';
  end if;
  if v_category in ('gift','internal') and exists(select 1 from public.pronto_businesses
   where id=v_business and business_type='pharmacy') then
   raise exception 'stock_usage_pharmacy_restricted' using errcode='42501';
  end if;
  insert into pronto_private.stock_usage_incidents
   (id,business_id,branch_id,session_id,product_id,product_name,unit,quantity,category,note,reported_by)
  values(v_id,v_business,v_branch,v_session,v_product.id,v_product.name,v_product.unit,v_qty,v_category,v_note,v_actor);
  v_state:='pending';
 elsif p_action in ('approve','reject') then
  if v_role not in ('owner','manager') then raise exception 'stock_usage_review_denied' using errcode='42501'; end if;
  v_state:=case when p_action='approve' then 'approved' else 'rejected' end;
  v_note:=nullif(btrim(p_data->>'note'),'');
  if p_action='reject' and (v_note is null or length(v_note) not between 3 and 180) then
   raise exception 'stock_usage_review_note' using errcode='22023';
  end if;
  select * into v_item from pronto_private.stock_usage_incidents where id=v_id
   and business_id=v_business and branch_id=v_branch for update;
  if not found then raise exception 'stock_usage_denied' using errcode='42501'; end if;
  if v_item.status=v_state then return jsonb_build_object('incident_id',v_id,'status',v_state); end if;
  if v_item.status<>'pending' then raise exception 'stock_usage_already_reviewed' using errcode='22023'; end if;

  if p_action='approve' then
   if v_item.category in ('gift','internal') and exists(select 1 from public.pronto_businesses
    where id=v_business and business_type='pharmacy') then
    raise exception 'stock_usage_pharmacy_restricted' using errcode='42501';
   end if;
   select * into v_product from public.pronto_products p where p.business_id=v_business
    and p.branch_id=v_branch and p.id=v_item.product_id and p.unit=v_item.unit for update;
   if not found or v_product.stock<v_item.quantity then
    raise exception 'stock_usage_insufficient_stock' using errcode='22023';
   end if;
   v_remaining:=v_item.quantity;
   -- Losses can remove expired lots. Gifts and internal use consume eligible stock only.
   for v_lot in select b.id,b.qty from public.pronto_batches b
    where b.business_id=v_business and b.product_id=v_product.id and b.qty>0
     and (v_item.category in ('damaged','spoiled') or b.expires_on is null or b.expires_on>=v_today)
    order by b.expires_on asc nulls last,b.received_at,b.id for update
   loop
    exit when v_remaining<=0;
    v_take:=least(v_remaining,v_lot.qty);
    update public.pronto_batches set qty=qty-v_take where id=v_lot.id;
    insert into public.pronto_stock_movements(business_id,product_id,batch_id,actor_id,kind,qty_delta,reference_id,reason)
     values(v_business,v_product.id,v_lot.id,v_actor,'adjust',-v_take,v_id,v_item.note);
    v_remaining:=v_remaining-v_take;
   end loop;
   if v_remaining>0 then raise exception 'stock_usage_insufficient_stock' using errcode='22023'; end if;
   update public.pronto_products set stock=stock-v_item.quantity,revision=revision+1 where id=v_product.id;
  end if;
  update pronto_private.stock_usage_incidents set status=v_state,reviewed_by=v_actor,reviewed_at=now(),
   review_note=case when p_action='reject' then v_note end where id=v_id;
 else
  raise exception 'stock_usage_invalid' using errcode='22023';
 end if;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(v_business,v_actor,'stock.usage_'||p_action,jsonb_build_object('incident_id',v_id,'branch_id',v_branch));
 return jsonb_build_object('incident_id',v_id,'status',v_state);
end $$;
revoke all on function public.pronto_stock_usage_action(text,jsonb) from public,anon,authenticated;
grant execute on function public.pronto_stock_usage_action(text,jsonb) to authenticated;
