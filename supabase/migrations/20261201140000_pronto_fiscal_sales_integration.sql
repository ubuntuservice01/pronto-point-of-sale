-- Fiscal integration for the Supabase merchant POS.
-- Keeps the existing checkout/stock/payment RPCs as the source of truth.
-- First release supports tax-inclusive catalogue prices; tax-exclusive checkout
-- requires a separate payment-allocation upgrade and is intentionally blocked.

do $$
declare v_definition text;
begin
 select pg_catalog.pg_get_functiondef('pronto_private.merchant_snapshot(uuid,uuid)'::regprocedure) into v_definition;
 v_definition:=replace(v_definition,
  '''min_stock'',p.min_stock,''active'',p.active,''photo_path'',p.photo_path',
  '''min_stock'',p.min_stock,''active'',p.active,''photo_path'',p.photo_path,
    ''fiscal_treatment'',p.fiscal_treatment,''fiscal_rate_bps'',p.fiscal_rate_bps,
    ''fiscal_exemption_reason'',p.fiscal_exemption_reason');
 if position('fiscal_treatment' in v_definition)=0 then raise exception 'merchant_snapshot_fiscal_patch_failed';end if;
 execute v_definition;
end $$;

create or replace function pronto_private.apply_sale_fiscal(p_sale uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare v_business uuid;v_settings record;v_snapshot jsonb;v_sale_date date;
begin
 select s.business_id,(s.created_at at time zone 'Africa/Maputo')::date
 into v_business,v_sale_date from public.pronto_sales s where s.id=p_sale;
 if v_business is null then raise exception 'fiscal_sale_missing' using errcode='22023';end if;
 select * into v_settings from public.pronto_fiscal_settings f where f.business_id=v_business;
 if not found then return;end if;
 if v_sale_date<v_settings.effective_from then return;end if;
 if not v_settings.prices_include_vat then raise exception 'fiscal_tax_exclusive_requires_checkout_update' using errcode='22023';end if;
 with source as (
  select i.id,i.product_id,i.line_total_cents,row_number() over(order by i.product_id,i.id) rn,
   count(*) over() line_count,coalesce(sum(i.line_total_cents) over(),0) gross_subtotal,s.discount_cents,
   p.category,p.fiscal_treatment product_treatment,p.fiscal_rate_bps product_rate,p.fiscal_exemption_reason product_reason,
   r.treatment category_treatment,r.rate_bps category_rate,r.exemption_reason category_reason
  from public.pronto_sale_items i join public.pronto_sales s on s.id=i.sale_id and s.business_id=i.business_id
  join public.pronto_products p on p.id=i.product_id and p.business_id=i.business_id
  left join public.pronto_fiscal_category_rules r on r.business_id=i.business_id and r.category=p.category
  where i.sale_id=p_sale and i.business_id=v_business
 ), discounts as (
  select *,case when rn=line_count then discount_cents-
   coalesce(sum(case when rn<line_count then round(discount_cents*line_total_cents::numeric/nullif(gross_subtotal,0))::bigint else 0 end) over(),0)
   else round(discount_cents*line_total_cents::numeric/nullif(gross_subtotal,0))::bigint end discount_share
  from source
 ), rated as (
  select *,coalesce(product_treatment,category_treatment,'standard') treatment,
   case when v_settings.tax_regime<>'vat_registered' then 0
    when coalesce(product_treatment,category_treatment,'standard') in ('exempt','out_of_scope') then 0
    else case when product_treatment is not null then coalesce(product_rate,v_settings.default_rate_bps)
     else coalesce(category_rate,v_settings.default_rate_bps) end end rate_bps,
   coalesce(product_reason,category_reason) reason from discounts
 ), calculated as (
  select *,greatest(0,line_total_cents-discount_share) discounted_gross,
   case when rate_bps=0 then greatest(0,line_total_cents-discount_share)
    else round(greatest(0,line_total_cents-discount_share)::numeric*10000/(10000+rate_bps))::bigint end net_cents
  from rated
 ), updated as (
  update public.pronto_sale_items i set net_amount_cents=c.net_cents,vat_amount_cents=c.discounted_gross-c.net_cents,
   fiscal_rate_bps=c.rate_bps,fiscal_treatment=c.treatment,fiscal_exemption_reason=c.reason
  from calculated c where i.id=c.id
  returning i.net_amount_cents,i.vat_amount_cents,i.product_id,i.fiscal_treatment,i.fiscal_rate_bps,i.fiscal_exemption_reason
 )
 select pg_catalog.jsonb_build_object('tax_regime',v_settings.tax_regime,'prices_include_vat',v_settings.prices_include_vat,
  'effective_from',v_settings.effective_from,'lines',coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
   'product_id',u.product_id,'net_cents',u.net_amount_cents,'vat_cents',u.vat_amount_cents,
   'treatment',u.fiscal_treatment,'rate_bps',u.fiscal_rate_bps,'exemption_reason',u.fiscal_exemption_reason
  ) order by u.product_id),'[]'::jsonb)) into v_snapshot from updated u;
 update public.pronto_sales set
  net_subtotal_cents=coalesce((select sum(net_amount_cents) from public.pronto_sale_items where sale_id=p_sale and business_id=v_business),0),
  vat_amount_cents=coalesce((select sum(vat_amount_cents) from public.pronto_sale_items where sale_id=p_sale and business_id=v_business),0),
  fiscal_snapshot=v_snapshot where id=p_sale and business_id=v_business;
end $$;
revoke all on function pronto_private.apply_sale_fiscal(uuid) from public,anon,authenticated;

create or replace function public.pronto_merchant_action(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_result jsonb;v_sale uuid;
begin
 if p_action in ('customer_save','credit_policy','credit_sale','debt_payment','cash_close')
  or (p_action='sale_complete' and coalesce(p_data->>'customer_id','')<>'') then
  v_result:=pronto_private.credit_action(p_action,p_data);
 else v_result:=pronto_private.merchant_action(p_action,p_data);end if;
 if p_action in ('sale_complete','credit_sale') and coalesce(v_result->>'sale_id','')<>'' then
  v_sale:=(v_result->>'sale_id')::uuid;perform pronto_private.apply_sale_fiscal(v_sale);
 end if;
 return v_result;
end $$;
revoke all on function public.pronto_merchant_action(text,jsonb) from public,anon;
grant execute on function public.pronto_merchant_action(text,jsonb) to authenticated;

alter table public.pronto_return_headers
 add column if not exists net_amount_cents bigint check(net_amount_cents is null or net_amount_cents>=0),
 add column if not exists vat_amount_cents bigint check(vat_amount_cents is null or vat_amount_cents>=0),
 add column if not exists fiscal_snapshot jsonb;
alter table public.pronto_return_lines
 add column if not exists net_amount_cents bigint check(net_amount_cents is null or net_amount_cents>=0),
 add column if not exists vat_amount_cents bigint check(vat_amount_cents is null or vat_amount_cents>=0);

create or replace function pronto_private.apply_return_fiscal(p_return uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare v_business uuid;v_sale uuid;v_snapshot jsonb;
begin
 select h.business_id,h.sale_id into v_business,v_sale from public.pronto_return_headers h where h.id=p_return;
 if v_business is null then raise exception 'fiscal_return_missing' using errcode='22023';end if;
 update public.pronto_return_lines l set
  net_amount_cents=round(i.net_amount_cents*l.qty/nullif(i.qty,0))::bigint,
  vat_amount_cents=round(i.vat_amount_cents*l.qty/nullif(i.qty,0))::bigint
 from public.pronto_sale_items i where l.return_id=p_return and i.business_id=l.business_id
  and i.sale_id=v_sale and i.product_id=l.product_id;
 select pg_catalog.jsonb_build_object('original_sale_id',v_sale,
  'net_cents',coalesce(sum(l.net_amount_cents),0),'vat_cents',coalesce(sum(l.vat_amount_cents),0))
 into v_snapshot from public.pronto_return_lines l where l.return_id=p_return and l.business_id=v_business;
 update public.pronto_return_headers set net_amount_cents=(v_snapshot->>'net_cents')::bigint,
  vat_amount_cents=(v_snapshot->>'vat_cents')::bigint,fiscal_snapshot=v_snapshot
 where id=p_return and business_id=v_business;
end $$;
revoke all on function pronto_private.apply_return_fiscal(uuid) from public,anon,authenticated;

create or replace function public.pronto_return_action(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_result jsonb;v_return uuid;
begin
 v_result:=pronto_private.return_action(p_action,p_data);
 if p_action='return_confirm' and coalesce(v_result->>'return_id','')<>'' then
  v_return:=(v_result->>'return_id')::uuid;perform pronto_private.apply_return_fiscal(v_return);
 end if;
 return v_result;
end $$;
revoke all on function public.pronto_return_action(text,jsonb) from public,anon;
grant execute on function public.pronto_return_action(text,jsonb) to authenticated;

do $$
declare v_definition text;
begin
 select pg_catalog.pg_get_functiondef('pronto_private.return_snapshot(uuid,uuid)'::regprocedure) into v_definition;
 v_definition:=replace(v_definition,
  '''id'',r.id,''sale_id'',r.sale_id,''amount_cents'',r.amount_cents,',
  '''id'',r.id,''sale_id'',r.sale_id,''amount_cents'',r.amount_cents,
   ''net_amount_cents'',r.net_amount_cents,''vat_amount_cents'',r.vat_amount_cents,');
 if position('net_amount_cents' in v_definition)=0 then raise exception 'return_snapshot_fiscal_patch_failed';end if;
 execute v_definition;
end $$;

create or replace function public.pronto_inventory_action(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_result jsonb;v_role text;v_product uuid;v_business uuid;v_branch uuid;
 v_treatment text;v_rate integer;v_reason text;
begin
 v_result:=pronto_private.inventory_action(p_action,p_data);
 if p_action='product_update' and p_data ? 'fiscal_treatment' then
  v_business:=(p_data->>'business_id')::uuid;v_branch:=(p_data->>'branch_id')::uuid;
  v_product:=(p_data->>'product_id')::uuid;v_role:=pronto_private.member_role(v_business);
  if coalesce(v_role,'') not in ('owner','manager') then raise exception 'fiscal_product_permission' using errcode='42501';end if;
  v_treatment:=nullif(p_data->>'fiscal_treatment','');v_rate:=nullif(p_data->>'fiscal_rate_bps','')::integer;
  v_reason:=nullif(pg_catalog.btrim(p_data->>'fiscal_exemption_reason'),'');
  if v_treatment is not null and v_treatment not in ('standard','reduced','exempt','out_of_scope','custom')
   or v_rate is not null and v_rate not between 0 and 3000
   or v_treatment in ('exempt','out_of_scope') and length(coalesce(v_reason,''))<3
   or v_treatment not in ('exempt','out_of_scope') and v_reason is not null then
   raise exception 'fiscal_product_rule_invalid' using errcode='22023';end if;
  update public.pronto_products set fiscal_treatment=v_treatment,fiscal_rate_bps=v_rate,fiscal_exemption_reason=v_reason
   where id=v_product and business_id=v_business and branch_id=v_branch and revision=(v_result->>'revision')::integer;
  if not found then raise exception 'revision_conflict' using errcode='40001';end if;
 end if;
 return v_result;
end $$;
revoke all on function public.pronto_inventory_action(text,jsonb) from public,anon;
grant execute on function public.pronto_inventory_action(text,jsonb) to authenticated;

do $$
declare v_definition text;
begin
 select pg_catalog.pg_get_functiondef('pronto_private.fiscal_settings_save(jsonb)'::regprocedure) into v_definition;
 v_definition:=replace(v_definition,'if v_regime not in (','if not v_include or v_regime not in (');
 if position('if not v_include or v_regime not in (' in v_definition)=0 then raise exception 'fiscal_inclusive_price_guard_failed';end if;
 execute v_definition;
end $$;

create or replace function public.pronto_finance_action(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_result jsonb;v_id uuid;v_total bigint;v_net bigint;v_vat bigint;v_deductible bigint;v_nuit text;v_doc text;
begin
 v_result:=pronto_private.finance_action(p_action,p_data);
 if p_action in ('purchase_receive','expense_add') then
  v_id:=case when p_action='purchase_receive' then (v_result->>'purchase_id')::uuid else (v_result->>'expense_id')::uuid end;
  if p_action='purchase_receive' then select total_cents into v_total from public.pronto_purchases where id=v_id;
  else select amount_cents into v_total from public.pronto_expenses where id=v_id;end if;
  v_net:=coalesce(nullif(p_data->>'net_amount_cents','')::bigint,v_total);
  v_vat:=coalesce(nullif(p_data->>'vat_amount_cents','')::bigint,0);
  v_deductible:=coalesce(nullif(p_data->>'deductible_vat_cents','')::bigint,0);
  v_nuit:=nullif(pg_catalog.btrim(p_data->>'supplier_nuit'),'');
  v_doc:=nullif(pg_catalog.btrim(coalesce(p_data->>'document_number',p_data->>'invoice_ref')),'');
  if v_net<0 or v_vat<0 or v_deductible<0 or v_net+v_vat<>v_total or v_deductible>v_vat
   or length(coalesce(v_doc,''))>120 or (v_nuit is not null and v_nuit !~ '^[0-9]{9}$') then
   raise exception 'fiscal_document_amounts_invalid' using errcode='22023';end if;
  if p_action='purchase_receive' then
   update public.pronto_purchases set supplier_nuit=v_nuit,document_number=v_doc,
    net_amount_cents=v_net,vat_amount_cents=v_vat,deductible_vat_cents=v_deductible where id=v_id;
  else
   update public.pronto_expenses set supplier_nuit=v_nuit,document_number=v_doc,
    net_amount_cents=v_net,vat_amount_cents=v_vat,deductible_vat_cents=v_deductible where id=v_id;
  end if;
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values((p_data->>'business_id')::uuid,auth.uid(),
    case when p_action='purchase_receive' then 'fiscal.purchase_details' else 'fiscal.expense_details' end,
    pg_catalog.jsonb_build_object('record_id',v_id,'net_amount_cents',v_net,'vat_amount_cents',v_vat,
     'deductible_vat_cents',v_deductible,'supplier_nuit',v_nuit,'document_number',v_doc));
 end if;
 return v_result;
end $$;
revoke all on function public.pronto_finance_action(text,jsonb) from public,anon;
grant execute on function public.pronto_finance_action(text,jsonb) to authenticated;

do $$
declare v_definition text;
begin
 select pg_catalog.pg_get_functiondef('pronto_private.reports_snapshot(uuid,uuid,date,date)'::regprocedure) into v_definition;
 v_definition:=replace(v_definition,
  '''received_cents'',v_received,''expenses_cents'',v_expenses,',
  '''received_cents'',v_received,''expenses_cents'',v_expenses,
   ''sales_net_of_vat_cents'',coalesce((select sum(s.net_subtotal_cents) from public.pronto_sales s
    where s.business_id=p_business and (p_branch is null or s.branch_id=p_branch)
     and (v_role<>''cashier'' or s.seller_id=v_actor) and s.created_at>=v_start and s.created_at<v_stop),0),
   ''output_vat_cents'',coalesce((select sum(s.vat_amount_cents) from public.pronto_sales s
    where s.business_id=p_business and (p_branch is null or s.branch_id=p_branch)
     and (v_role<>''cashier'' or s.seller_id=v_actor) and s.created_at>=v_start and s.created_at<v_stop),0)
    -coalesce((select sum(r.vat_amount_cents) from public.pronto_return_headers r
     where r.business_id=p_business and (p_branch is null or r.branch_id=p_branch)
      and r.created_at>=v_start and r.created_at<v_stop),0),
   ''deductible_vat_cents'',case when v_role in (''owner'',''manager'',''finance'') then
    coalesce((select sum(pu.deductible_vat_cents) from public.pronto_purchases pu
     where pu.business_id=p_business and (p_branch is null or pu.branch_id=p_branch)
      and pu.created_at>=v_start and pu.created_at<v_stop),0)
    +coalesce((select sum(e.deductible_vat_cents) from public.pronto_expenses e
     where e.business_id=p_business and (p_branch is null or e.branch_id=p_branch)
      and e.created_at>=v_start and e.created_at<v_stop and e.reversed_at is null),0)
    else 0 end,');
 if position('output_vat_cents' in v_definition)=0 then raise exception 'reports_snapshot_fiscal_patch_failed';end if;
 execute v_definition;
end $$;

do $$
declare v_definition text;
begin
 select pg_catalog.pg_get_functiondef('pronto_private.finance_snapshot(uuid,uuid)'::regprocedure) into v_definition;
 v_definition:=replace(v_definition,
  '''balance_cents'',p.balance_cents,''items'',p.items,''created_at'',p.created_at',
  '''balance_cents'',p.balance_cents,''items'',p.items,''created_at'',p.created_at,
   ''supplier_nuit'',p.supplier_nuit,''document_number'',p.document_number,
   ''net_amount_cents'',p.net_amount_cents,''vat_amount_cents'',p.vat_amount_cents,
   ''deductible_vat_cents'',p.deductible_vat_cents');
 v_definition:=replace(v_definition,
  '''method'',e.method,''created_at'',e.created_at',
  '''method'',e.method,''created_at'',e.created_at,''supplier_nuit'',e.supplier_nuit,
   ''document_number'',e.document_number,''net_amount_cents'',e.net_amount_cents,
   ''vat_amount_cents'',e.vat_amount_cents,''deductible_vat_cents'',e.deductible_vat_cents');
 if position('deductible_vat_cents' in v_definition)=0 then raise exception 'finance_snapshot_fiscal_patch_failed';end if;
 execute v_definition;
end $$;
