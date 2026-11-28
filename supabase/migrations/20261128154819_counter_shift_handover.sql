-- Physical count records never post inventory adjustments or cash movements.
create table pronto_private.shift_count_settings (
 business_id uuid not null,
 branch_id uuid not null,
 product_ids uuid[] not null check (cardinality(product_ids)<=30),
 primary key (business_id,branch_id),
 foreign key (business_id,branch_id) references public.pronto_branches(business_id,id)
);

create table pronto_private.shift_handovers (
 session_id uuid primary key references public.pronto_cash_sessions(id),
 business_id uuid not null,
 branch_id uuid not null,
 terminal text not null,
 outgoing_id uuid not null references auth.users(id),
 submitted_at timestamptz not null default now(),
 expected_cash_cents bigint not null,
 counted_cash_cents bigint not null,
 stock_counts jsonb not null,
 incoming_id uuid references auth.users(id),
 received_at timestamptz,
 receipt_issue text,
 foreign key (business_id,branch_id) references public.pronto_branches(business_id,id),
 check (incoming_id is null or incoming_id<>outgoing_id),
 check ((incoming_id is null)=(received_at is null)),
 check (receipt_issue is null or (incoming_id is not null and length(receipt_issue) between 3 and 250))
);
create index shift_handovers_branch_recent on pronto_private.shift_handovers(business_id,branch_id,submitted_at desc);
create index shift_handovers_branch_pending on pronto_private.shift_handovers(business_id,branch_id,submitted_at desc)
 where received_at is null;

alter table pronto_private.shift_count_settings enable row level security;
alter table pronto_private.shift_handovers enable row level security;
revoke all on pronto_private.shift_count_settings,pronto_private.shift_handovers from public,anon,authenticated;

create function pronto_private.shift_handover_role(p_business uuid,p_branch uuid)
returns text language plpgsql stable security definer set search_path='' as $$
declare v_role text:=pronto_private.member_role(p_business);
begin
 if coalesce(v_role,'') not in ('owner','manager','cashier')
  or not pronto_private.branch_allowed(p_business,p_branch)
  or not exists(select 1 from public.pronto_branches b
   where b.business_id=p_business and b.id=p_branch and b.active) then
  raise exception 'shift_access_denied' using errcode='42501';
 end if;
 return v_role;
end $$;
revoke all on function pronto_private.shift_handover_role(uuid,uuid) from public,anon,authenticated;

create function public.pronto_shift_handover_snapshot(p_business uuid,p_branch uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 v_role text:=pronto_private.shift_handover_role(p_business,p_branch);
 v_actor uuid:=(select auth.uid());
 v_products uuid[]:=coalesce((select product_ids from pronto_private.shift_count_settings
  where business_id=p_business and branch_id=p_branch),'{}'::uuid[]);
begin
 return jsonb_build_object(
  'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'unit',p.unit)
    order by p.name,p.id)
   from public.pronto_products p where p.business_id=p_business and p.branch_id=p_branch
    and p.active and p.id=any(v_products)),'[]'::jsonb),
  'sessions',coalesce((select jsonb_agg(to_jsonb(s) order by s.closed_at desc)
   from (select c.id,c.device_id as terminal,c.closed_at from public.pronto_cash_sessions c
    where c.business_id=p_business and c.branch_id=p_branch and c.operator_id=v_actor
     and c.closed_by=v_actor and c.status='closed'
     and c.counted_cash_cents is not null and c.expected_at_close_cents is not null
     and not exists(select 1 from pronto_private.shift_handovers h where h.session_id=c.id)
    order by c.closed_at desc limit 25) s),'[]'::jsonb),
  'handovers',coalesce((select jsonb_agg(jsonb_build_object(
     'session_id',h.session_id,'terminal',h.terminal,'outgoing_id',h.outgoing_id,
     'outgoing_name',coalesce(o.display_name,'Operador'),'submitted_at',h.submitted_at,
     'incoming_id',h.incoming_id,'incoming_name',i.display_name,'received_at',h.received_at,
     'receipt_issue',h.receipt_issue,'stock_counts',h.stock_counts,
     'expected_cash_cents',case when v_role in ('owner','manager') or h.outgoing_id=v_actor
       then h.expected_cash_cents end,
     'counted_cash_cents',case when v_role in ('owner','manager') or h.outgoing_id=v_actor
       then h.counted_cash_cents end)
     order by (h.received_at is null) desc,h.submitted_at desc)
   from (select * from pronto_private.shift_handovers r
    where r.business_id=p_business and r.branch_id=p_branch
     and (v_role in ('owner','manager') or r.received_at is null
      or r.outgoing_id=v_actor or r.incoming_id=v_actor)
    order by (r.received_at is null) desc,r.submitted_at desc limit 50) h
   left join public.pronto_profiles o on o.user_id=h.outgoing_id
   left join public.pronto_profiles i on i.user_id=h.incoming_id),'[]'::jsonb));
end $$;
revoke all on function public.pronto_shift_handover_snapshot(uuid,uuid) from public,anon,authenticated;
grant execute on function public.pronto_shift_handover_snapshot(uuid,uuid) to authenticated;

create function public.pronto_shift_handover_action(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_actor uuid:=(select auth.uid());
 v_business uuid; v_branch uuid; v_role text; v_session_id uuid;
 v_products uuid[]; v_rows jsonb; v_counts jsonb; v_issue text;
 v_session public.pronto_cash_sessions%rowtype;
 v_handover pronto_private.shift_handovers%rowtype;
begin
 if p_action is null or jsonb_typeof(p_data) is distinct from 'object' or pg_column_size(p_data)>12000 then
  raise exception 'shift_invalid_request' using errcode='22023';
 end if;
 v_business:=(p_data->>'business_id')::uuid;
 v_branch:=(p_data->>'branch_id')::uuid;
 v_role:=pronto_private.shift_handover_role(v_business,v_branch);

 if p_action='settings' then
  if v_role<>'owner' then raise exception 'shift_owner_required' using errcode='42501'; end if;
  if jsonb_typeof(p_data->'product_ids') is distinct from 'array'
   or jsonb_array_length(p_data->'product_ids')>30 then
   raise exception 'shift_invalid_products' using errcode='22023';
  end if;
  select coalesce(array_agg(distinct x.value::uuid order by x.value::uuid),'{}'::uuid[])
   into v_products from jsonb_array_elements_text(p_data->'product_ids') x(value);
  if exists(select 1 from unnest(v_products) x(id) where not exists(
   select 1 from public.pronto_products p where p.business_id=v_business and p.branch_id=v_branch
    and p.id=x.id and p.active)) then
   raise exception 'shift_invalid_products' using errcode='22023';
  end if;
  insert into pronto_private.shift_count_settings(business_id,branch_id,product_ids)
   values(v_business,v_branch,v_products)
   on conflict(business_id,branch_id) do update set product_ids=excluded.product_ids;
  return jsonb_build_object('product_ids',v_products);
 end if;

 v_session_id:=(p_data->>'session_id')::uuid;
 if p_action='submit' then
  select * into v_session from public.pronto_cash_sessions s
   where s.id=v_session_id and s.business_id=v_business and s.branch_id=v_branch
    and s.operator_id=v_actor and s.closed_by=v_actor and s.status='closed'
    and s.expected_at_close_cents is not null and s.counted_cash_cents is not null for update;
  if not found then raise exception 'shift_closed_cash_required' using errcode='42501'; end if;
  if jsonb_typeof(p_data->'counts') is distinct from 'object'
   or exists(select 1 from jsonb_each_text(p_data->'counts') c
    where coalesce(c.value,'') !~ '^[0-9]{1,13}(\.[0-9]{1,3})?$') then
   raise exception 'shift_invalid_counts' using errcode='22023';
  end if;
  select jsonb_object_agg(c.key,c.value::numeric) into v_counts from jsonb_each_text(p_data->'counts') c;
  select * into v_handover from pronto_private.shift_handovers where session_id=v_session_id;
  if found then
   if (select jsonb_object_agg(c->>'id',c->'counted') from jsonb_array_elements(v_handover.stock_counts) c)
     is distinct from v_counts then
    raise exception 'shift_already_submitted' using errcode='22023';
   end if;
   return jsonb_build_object('session_id',v_session_id,'state','submitted');
  end if;
  select s.product_ids into v_products from pronto_private.shift_count_settings s
    where s.business_id=v_business and s.branch_id=v_branch for share;
  -- Lock the catalogue entries until their expected stock has been captured.
  perform 1 from public.pronto_products p where p.business_id=v_business and p.branch_id=v_branch
   and p.active and p.id=any(v_products) order by p.id for share;
  select array_agg(p.id order by p.id) into v_products from public.pronto_products p
   where p.business_id=v_business and p.branch_id=v_branch and p.active and p.id=any(v_products);
  if v_products is null then raise exception 'shift_no_products' using errcode='22023'; end if;
  if v_counts is null or (select count(*) from jsonb_each(v_counts))<>cardinality(v_products)
   or exists(select 1 from unnest(v_products) x(id) where not (v_counts ? (x.id::text))) then
   raise exception 'shift_invalid_counts' using errcode='22023';
  end if;
  select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'unit',p.unit,
    'expected',p.stock,'counted',v_counts->(p.id::text)) order by p.name,p.id)
   into v_rows from public.pronto_products p where p.id=any(v_products);
  insert into pronto_private.shift_handovers(session_id,business_id,branch_id,terminal,outgoing_id,
   expected_cash_cents,counted_cash_cents,stock_counts)
  values(v_session_id,v_business,v_branch,v_session.device_id,v_actor,
   v_session.expected_at_close_cents,v_session.counted_cash_cents,v_rows);
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(v_business,v_actor,'cash.shift_submitted',jsonb_build_object('branch_id',v_branch,'session_id',v_session_id));
  return jsonb_build_object('session_id',v_session_id,'state','submitted');
 end if;

 if p_action='receive' then
  v_issue:=nullif(btrim(p_data->>'receipt_issue'),'');
  if v_issue is not null and length(v_issue) not between 3 and 250 then
   raise exception 'shift_invalid_issue' using errcode='22023';
  end if;
  select * into v_handover from pronto_private.shift_handovers h
   where h.session_id=v_session_id and h.business_id=v_business and h.branch_id=v_branch for update;
  if not found or v_handover.outgoing_id=v_actor then
   raise exception 'shift_different_operator_required' using errcode='42501';
  end if;
  if v_handover.incoming_id is not null then
   if v_handover.incoming_id<>v_actor or v_handover.receipt_issue is distinct from v_issue then
    raise exception 'shift_already_received' using errcode='22023';
   end if;
  else
   update pronto_private.shift_handovers set incoming_id=v_actor,received_at=now(),receipt_issue=v_issue
    where session_id=v_session_id;
   insert into public.pronto_audit_events(business_id,actor_id,event,payload)
    values(v_business,v_actor,'cash.shift_received',jsonb_build_object('branch_id',v_branch,
     'session_id',v_session_id,'has_issue',v_issue is not null));
  end if;
  return jsonb_build_object('session_id',v_session_id,'state','received');
 end if;

 raise exception 'shift_invalid_action' using errcode='22023';
end $$;
revoke all on function public.pronto_shift_handover_action(text,jsonb) from public,anon,authenticated;
grant execute on function public.pronto_shift_handover_action(text,jsonb) to authenticated;
