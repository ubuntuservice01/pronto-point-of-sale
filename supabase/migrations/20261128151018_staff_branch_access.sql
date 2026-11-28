-- NULL preserves company-wide access for existing members. A non-NULL array
-- allows only the selected active branches of the same business.
alter table public.pronto_memberships add column allowed_branch_ids uuid[];

create function pronto_private.branch_allowed(p_business uuid,p_branch uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((
  select m.role='owner' or m.allowed_branch_ids is null or
   (p_branch=any(m.allowed_branch_ids) and exists(
    select 1 from public.pronto_branches b
    where b.id=p_branch and b.business_id=p_business and b.active))
  from public.pronto_memberships m
  where m.business_id=p_business and m.user_id=(select auth.uid()) and m.active
 ),false);
$$;
revoke all on function pronto_private.branch_allowed(uuid,uuid) from public,anon,authenticated;
grant execute on function pronto_private.branch_allowed(uuid,uuid) to authenticated;

create function pronto_private.require_branch(p_business uuid,p_branch uuid)
returns void language plpgsql stable set search_path='' as $$
begin
 if exists(select 1 from public.pronto_memberships m
  where m.business_id=p_business and m.user_id=(select auth.uid())
   and m.role<>'owner' and m.allowed_branch_ids is not null)
  and not pronto_private.branch_allowed(p_business,p_branch) then
  raise exception 'branch_access_denied' using errcode='42501';
 end if;
end $$;
revoke all on function pronto_private.require_branch(uuid,uuid) from public,anon,authenticated;

create function pronto_private.owner_set_staff_branches(p_business uuid,p_user uuid,p_branches uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_before uuid[]; v_branches uuid[];
begin
 if coalesce(pronto_private.member_role(p_business),'')<>'owner' then
  raise exception 'owner_required' using errcode='42501';
 end if;
 select m.allowed_branch_ids into v_before from public.pronto_memberships m
 where m.business_id=p_business and m.user_id=p_user and m.role<>'owner' for update;
 if not found then raise exception 'staff_not_found' using errcode='22023'; end if;
 if p_branches is not null then
  if cardinality(p_branches) not between 1 and 40 or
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
revoke all on function pronto_private.owner_set_staff_branches(uuid,uuid,uuid[]) from public,anon,authenticated;

create function public.pronto_owner_set_staff_branches(p_business uuid,p_user uuid,p_branches uuid[])
returns jsonb language sql security definer set search_path='' as $$
 select pronto_private.owner_set_staff_branches(p_business,p_user,p_branches);
$$;
revoke all on function public.pronto_owner_set_staff_branches(uuid,uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.pronto_owner_set_staff_branches(uuid,uuid,uuid[]) to authenticated;

create function public.pronto_owner_assign_staff_with_branches(
 p_business uuid,p_user uuid,p_display_name text,p_role text,p_branches uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_account jsonb;
begin
 v_account:=pronto_private.owner_assign_staff(p_business,p_user,p_display_name,p_role);
 return v_account||pronto_private.owner_set_staff_branches(p_business,p_user,p_branches);
end $$;
revoke all on function public.pronto_owner_assign_staff_with_branches(uuid,uuid,text,text,uuid[]) from public,anon,authenticated;
grant execute on function public.pronto_owner_assign_staff_with_branches(uuid,uuid,text,text,uuid[]) to authenticated;

create or replace function public.pronto_owner_staff_snapshot(p_business uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_snapshot jsonb:=pronto_private.owner_staff_snapshot(p_business);
begin
 return jsonb_set(v_snapshot,'{staff}',coalesce((
  select jsonb_agg(s.person||jsonb_build_object('branch_ids',m.allowed_branch_ids) order by s.position)
  from jsonb_array_elements(v_snapshot->'staff') with ordinality as s(person,position)
  join public.pronto_memberships m on m.business_id=p_business and m.user_id=(s.person->>'user_id')::uuid
 ),'[]'::jsonb));
end $$;

-- Restrictive policies add the branch boundary to the existing role checks.
do $$
declare t record;
begin
 for t in select * from (values
  ('pronto_branches','pronto_private.branch_allowed(business_id,id)'),
  ('pronto_audit_events','pronto_private.branch_allowed(business_id,null)'),
  ('pronto_products','pronto_private.branch_allowed(business_id,branch_id)'),
  ('pronto_customers','pronto_private.branch_allowed(business_id,branch_id)'),
  ('pronto_cash_sessions','pronto_private.branch_allowed(business_id,branch_id)'),
  ('pronto_sales','pronto_private.branch_allowed(business_id,branch_id)'),
  ('pronto_debts','pronto_private.branch_allowed(business_id,branch_id)'),
  ('pronto_held_sales','pronto_private.branch_allowed(business_id,branch_id)'),
  ('pronto_purchases','pronto_private.branch_allowed(business_id,branch_id)'),
  ('pronto_expenses','pronto_private.branch_allowed(business_id,branch_id)'),
  ('pronto_expense_schedules','pronto_private.branch_allowed(business_id,branch_id)'),
  ('pronto_return_headers','pronto_private.branch_allowed(business_id,branch_id)'),
  ('pronto_cash_policies','pronto_private.branch_allowed(business_id,branch_id)'),
  ('pronto_pharmacy_sale_reviews','pronto_private.branch_allowed(business_id,branch_id)'),
  ('pronto_stock_transfers','pronto_private.branch_allowed(business_id,source_branch_id) or pronto_private.branch_allowed(business_id,target_branch_id)'),
  ('pronto_batches','exists(select 1 from public.pronto_products p where p.id=product_id)'),
  ('pronto_stock_movements','exists(select 1 from public.pronto_products p where p.id=product_id)'),
  ('pronto_medicine_details','exists(select 1 from public.pronto_products p where p.id=product_id)'),
  ('pronto_cash_movements','exists(select 1 from public.pronto_cash_sessions s where s.id=session_id)'),
  ('pronto_cash_difference_notes','exists(select 1 from public.pronto_cash_sessions s where s.id=session_id)'),
  ('pronto_sale_items','exists(select 1 from public.pronto_sales s where s.id=sale_id)'),
  ('pronto_payment_allocations','exists(select 1 from public.pronto_sales s where s.id=sale_id)'),
  ('pronto_refunds','exists(select 1 from public.pronto_sales s where s.id=sale_id)'),
  ('pronto_pharmacy_dispensations','exists(select 1 from public.pronto_sales s where s.id=sale_id)'),
  ('pronto_pharmacy_lot_holds','exists(select 1 from public.pronto_batches b where b.id=batch_id)'),
  ('pronto_debt_payments','exists(select 1 from public.pronto_debts d where d.id=debt_id)'),
  ('pronto_debt_ledger','exists(select 1 from public.pronto_debts d where d.id=debt_id)'),
  ('pronto_purchase_payments','exists(select 1 from public.pronto_purchases p where p.id=purchase_id)'),
  ('pronto_return_lines','exists(select 1 from public.pronto_return_headers h where h.id=return_id)'),
  ('pronto_stock_transfer_lines','exists(select 1 from public.pronto_stock_transfers t where t.id=transfer_id)')
 ) as policies(table_name,predicate) loop
  execute format('create policy staff_branch_scope on public.%I as restrictive for select to authenticated using (%s)',
   t.table_name,case when t.predicate like 'exists(%'
     then 'pronto_private.branch_allowed(business_id,null) or '||t.predicate
     else t.predicate end);
 end loop;
end $$;

-- Storage retains its existing object and role validation, with the same branch check.
create policy pronto_staff_photo_read_scope on storage.objects as restrictive for select to authenticated
 using(case when bucket_id='pronto-product-photos' and name ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/'
  then pronto_private.branch_allowed(split_part(name,'/',1)::uuid,split_part(name,'/',2)::uuid)
  else bucket_id<>'pronto-product-photos' end);
create policy pronto_staff_photo_write_scope on storage.objects as restrictive for insert to authenticated
 with check(case when bucket_id='pronto-product-photos' and name ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/'
  then pronto_private.branch_allowed(split_part(name,'/',1)::uuid,split_part(name,'/',2)::uuid)
  else bucket_id<>'pronto-product-photos' end);

-- Security-definer operations bypass RLS. Add the checks to their implementation
-- entry points, preserving the existing transaction logic, grants and settings.
do $migration$
declare r record; f record; v_definition text; v_body text; v_new text; v_delimiter text;
begin
 for r in select * from (values
  ('pronto_private.merchant_snapshot(uuid,uuid)','perform pronto_private.require_branch(p_business,p_branch);'),
  ('pronto_private.credit_snapshot(uuid,uuid)','perform pronto_private.require_branch(p_business,p_branch);'),
  ('pronto_private.finance_snapshot(uuid,uuid)','perform pronto_private.require_branch(p_business,p_branch);'),
  ('pronto_private.hold_list(uuid,uuid)','perform pronto_private.require_branch(p_business,p_branch);'),
  ('pronto_private.return_snapshot(uuid,uuid)','perform pronto_private.require_branch(p_business,p_branch);'),
  ('pronto_private.inventory_snapshot(uuid,uuid)','perform pronto_private.require_branch(p_business,p_branch);'),
  ('pronto_private.reports_snapshot(uuid,uuid,date,date)','perform pronto_private.require_branch(p_business,p_branch);'),
  ('pronto_private.pharmacy_snapshot(uuid,uuid)','perform pronto_private.require_branch(p_business,p_branch);'),
  ('pronto_private.pharmacy_trace_snapshot(uuid,uuid,date,date)','perform pronto_private.require_branch(p_business,p_branch);'),
  ('pronto_private.stock_conference_snapshot(uuid,uuid,date,date)','perform pronto_private.require_branch(p_business,p_branch);'),
  ('pronto_private.catalog_lifecycle(uuid,uuid,text,text,uuid,integer)','perform pronto_private.require_branch(p_business_id,p_branch_id);'),
  ('pronto_private.merchant_action(text,jsonb)','data'),
  ('pronto_private.credit_action(text,jsonb)',$check$
   perform pronto_private.require_branch((p_data->>'business_id')::uuid,(p_data->>'branch_id')::uuid);
   if p_action in ('customer_save','credit_policy','sale_complete','credit_sale')
    and nullif(p_data->>'customer_id','') is not null then
    perform pronto_private.require_branch((p_data->>'business_id')::uuid,(
     select c.branch_id from public.pronto_customers c
     where c.business_id=(p_data->>'business_id')::uuid and c.id=(p_data->>'customer_id')::uuid));
   elsif p_action='debt_payment' then
    perform pronto_private.require_branch((p_data->>'business_id')::uuid,(
     select coalesce(d.branch_id,s.branch_id) from public.pronto_debts d
     join public.pronto_sales s on s.business_id=d.business_id and s.id=d.sale_id
     where d.business_id=(p_data->>'business_id')::uuid and d.id=(p_data->>'debt_id')::uuid));
   end if;
   $check$),
  ('pronto_private.finance_action(text,jsonb)','data'),
  ('pronto_private.hold_action(text,jsonb)',$check$
   perform pronto_private.require_branch((p_data->>'business_id')::uuid,(p_data->>'branch_id')::uuid);
   if p_action='hold_save' and nullif(p_data->>'customer_id','') is not null then
    perform pronto_private.require_branch((p_data->>'business_id')::uuid,(
     select c.branch_id from public.pronto_customers c
     where c.business_id=(p_data->>'business_id')::uuid and c.id=(p_data->>'customer_id')::uuid));
   end if;
   $check$),
  ('pronto_private.return_action(text,jsonb)','data'),
  ('pronto_private.inventory_action(text,jsonb)','data'),
  ('pronto_private.cash_control(text,jsonb)',$check$
   if p_action='open' then
    -- Serialize drawer opening with a change to the operator's branch assignment.
    perform 1 from public.pronto_memberships m
    where m.business_id=nullif(p_data->>'business_id','')::uuid and m.user_id=(select auth.uid())
    for key share;
   end if;
   perform pronto_private.require_branch(nullif(p_data->>'business_id','')::uuid,nullif(p_data->>'branch_id','')::uuid);
   $check$),
  ('pronto_private.product_fraction(text,jsonb)','data'),
  ('pronto_private.pharmacy_action(text,jsonb)',$check$
   if p_action<>'professional_set' then
    perform pronto_private.require_branch((p_data->>'business_id')::uuid,(p_data->>'branch_id')::uuid);
   end if;
   $check$),
  ('pronto_private.photo_attach(jsonb)','data'),
  ('pronto_private.import_products_csv(jsonb)','data'),
  ('public.pronto_product_create_pending_photo(jsonb)','data'),
  ('public.pronto_product_attach_and_activate(jsonb)','data'),
  ('pronto_private.medicine_upsert(jsonb)',$check$
   perform pronto_private.require_branch((p_data->>'business_id')::uuid,(
    select p.branch_id from public.pronto_products p
    where p.business_id=(p_data->>'business_id')::uuid and p.id=(p_data->>'product_id')::uuid));
   $check$),
  ('pronto_private.pharmacy_lot_action(text,jsonb)',$check$
   perform pronto_private.require_branch((p_data->>'business_id')::uuid,(
    select p.branch_id from public.pronto_batches b join public.pronto_products p on p.id=b.product_id
    where b.business_id=(p_data->>'business_id')::uuid and b.id=(p_data->>'batch_id')::uuid));
   $check$),
  ('pronto_private.transfer_snapshot(uuid)',''),
  ('pronto_private.transfer_action(text,jsonb)',$check$
   if p_action='send' then
    perform pronto_private.require_branch((p_data->>'business_id')::uuid,(p_data->>'source_branch_id')::uuid);
    perform pronto_private.require_branch((p_data->>'business_id')::uuid,(p_data->>'target_branch_id')::uuid);
   elsif p_action in ('receive','cancel') then
    perform pronto_private.require_branch((p_data->>'business_id')::uuid,(
     select case when p_action='receive' then t.target_branch_id else t.source_branch_id end
     from public.pronto_stock_transfers t where t.business_id=(p_data->>'business_id')::uuid
      and t.id=(p_data->>'transfer_id')::uuid));
   end if;
   $check$)
 ) as checks(signature,guard) loop
  select pg_get_functiondef(p.oid),p.prosrc into strict v_definition,v_body
   from pg_proc p join pg_language l on l.oid=p.prolang
   where p.oid=r.signature::regprocedure and l.lanname='plpgsql' and p.prosecdef;
  v_new:=v_body;
  if r.guard<>'' then
   v_new:=regexp_replace(v_body,'(^|\n)([[:blank:]]*begin)\M',
    '\1\2'||chr(10)||case when r.guard='data' then
     ' perform pronto_private.require_branch((nullif(p_data->>''business_id'',''''))::uuid,(nullif(p_data->>''branch_id'',''''))::uuid);'
     else r.guard end,'i');
   if v_new=v_body then raise exception 'Missing function block in %',r.signature; end if;
  end if;
  -- Filter company-wide collections before applying their limits.
  for f in select * from (values
   ('pronto_private.merchant_snapshot(uuid,uuid)',
    'where br.business_id=p_business and br.active',
    'where br.business_id=p_business and br.active and pronto_private.branch_allowed(p_business,br.id)'),
   ('pronto_private.merchant_snapshot(uuid,uuid)',
    $match$'products',coalesce(($match$,
    $match$'branch_scope_limited',not pronto_private.branch_allowed(p_business,null),'products',coalesce(($match$),
   ('pronto_private.credit_snapshot(uuid,uuid)',
    'from public.pronto_customers z where z.business_id=p_business',
    'from public.pronto_customers z where z.business_id=p_business and pronto_private.branch_allowed(p_business,z.branch_id)'),
   ('pronto_private.credit_snapshot(uuid,uuid)',
    'from public.pronto_debts z where z.business_id=p_business',
    'from public.pronto_debts z where z.business_id=p_business and pronto_private.branch_allowed(p_business,coalesce(z.branch_id,(select s.branch_id from public.pronto_sales s where s.id=z.sale_id)))'),
   ('pronto_private.credit_snapshot(uuid,uuid)',
    'from public.pronto_debt_payments z where z.business_id=p_business',
    $match$from public.pronto_debt_payments z where z.business_id=p_business
      and pronto_private.branch_allowed(p_business,(
       select coalesce(d.branch_id,s.branch_id) from public.pronto_debts d
       join public.pronto_sales s on s.business_id=d.business_id and s.id=d.sale_id where d.id=z.debt_id))
      and pronto_private.branch_allowed(p_business,(select cs.branch_id from public.pronto_cash_sessions cs where cs.id=z.session_id))$match$),
   ('pronto_private.credit_snapshot(uuid,uuid)',
    'and z.customer_id is not null',
    'and z.customer_id is not null and pronto_private.branch_allowed(p_business,z.branch_id)'),
   ('pronto_private.transfer_snapshot(uuid)',
    'where t0.business_id=p_business',
    $match$where t0.business_id=p_business and (pronto_private.branch_allowed(p_business,t0.source_branch_id)
      or pronto_private.branch_allowed(p_business,t0.target_branch_id))$match$)
  ) as filters(signature,old_text,new_text) where filters.signature=r.signature loop
   if strpos(v_new,f.old_text)=0 then raise exception 'Missing snapshot filter in %',r.signature; end if;
   v_new:=replace(v_new,f.old_text,f.new_text);
  end loop;
  -- Replace the body only so argument defaults, volatility and search_path are retained.
  v_delimiter:=substring(v_definition from 'AS (\$[a-zA-Z_0-9]*\$)');
  if v_delimiter is null or strpos(v_definition,v_delimiter||v_body||v_delimiter)=0 then
   raise exception 'Missing function definition in %',r.signature;
  end if;
  execute replace(v_definition,v_delimiter||v_body||v_delimiter,v_delimiter||v_new||v_delimiter);
 end loop;
end
$migration$;
