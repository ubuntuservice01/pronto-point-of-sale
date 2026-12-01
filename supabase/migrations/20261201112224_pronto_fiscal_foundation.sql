-- Pronto POS fiscal foundation. Business-scoped and RLS protected.
create table if not exists public.pronto_fiscal_settings (
 business_id uuid primary key references public.pronto_businesses(id) on delete cascade,
 tax_regime text not null default 'not_registered' check(tax_regime in ('vat_registered','small_taxpayer','exempt','not_registered')),
 prices_include_vat boolean not null default true,
 effective_from date not null default current_date,
 default_rate_bps integer not null default 1600 check(default_rate_bps between 0 and 3000),
 updated_by uuid references auth.users(id), updated_at timestamptz not null default now()
);
create table if not exists public.pronto_fiscal_category_rules (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references public.pronto_businesses(id) on delete cascade,
 category text not null check(length(btrim(category)) between 1 and 100),
 treatment text not null check(treatment in ('standard','reduced','exempt','out_of_scope','custom')),
 rate_bps integer not null default 0 check(rate_bps between 0 and 3000), exemption_reason text,
 updated_at timestamptz not null default now(), unique(business_id,category),
 check((treatment in ('exempt','out_of_scope') and rate_bps=0 and length(btrim(coalesce(exemption_reason,'')))>=3)
  or (treatment in ('standard','reduced','custom') and exemption_reason is null))
);
alter table public.pronto_products add column if not exists fiscal_treatment text check(fiscal_treatment is null or fiscal_treatment in ('standard','reduced','exempt','out_of_scope','custom')),
 add column if not exists fiscal_rate_bps integer check(fiscal_rate_bps is null or fiscal_rate_bps between 0 and 3000),
 add column if not exists fiscal_exemption_reason text;
alter table public.pronto_sales add column if not exists net_subtotal_cents bigint check(net_subtotal_cents is null or net_subtotal_cents>=0),
 add column if not exists vat_amount_cents bigint check(vat_amount_cents is null or vat_amount_cents>=0), add column if not exists fiscal_snapshot jsonb;
alter table public.pronto_sale_items add column if not exists net_amount_cents bigint check(net_amount_cents is null or net_amount_cents>=0),
 add column if not exists vat_amount_cents bigint check(vat_amount_cents is null or vat_amount_cents>=0),
 add column if not exists fiscal_rate_bps integer check(fiscal_rate_bps is null or fiscal_rate_bps between 0 and 3000),
 add column if not exists fiscal_treatment text check(fiscal_treatment is null or fiscal_treatment in ('standard','reduced','exempt','out_of_scope','custom')),
 add column if not exists fiscal_exemption_reason text;
alter table public.pronto_purchases add column if not exists supplier_nuit text check(supplier_nuit is null or supplier_nuit ~ '^[0-9]{9}$'),
 add column if not exists document_number text, add column if not exists net_amount_cents bigint check(net_amount_cents is null or net_amount_cents>=0),
 add column if not exists vat_amount_cents bigint check(vat_amount_cents is null or vat_amount_cents>=0),
 add column if not exists deductible_vat_cents bigint check(deductible_vat_cents is null or deductible_vat_cents between 0 and coalesce(vat_amount_cents,0));
alter table public.pronto_expenses add column if not exists supplier_nuit text check(supplier_nuit is null or supplier_nuit ~ '^[0-9]{9}$'),
 add column if not exists document_number text, add column if not exists net_amount_cents bigint check(net_amount_cents is null or net_amount_cents>=0),
 add column if not exists vat_amount_cents bigint check(vat_amount_cents is null or vat_amount_cents>=0),
 add column if not exists deductible_vat_cents bigint check(deductible_vat_cents is null or deductible_vat_cents between 0 and coalesce(vat_amount_cents,0));
create table if not exists public.pronto_fiscal_documents (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references public.pronto_businesses(id) on delete cascade,
 branch_id uuid, document_type text not null check(document_type in ('invoice_reference','receipt_reference','credit_note_reference','supplier_invoice','expense_receipt','correction')),
 document_number text not null check(length(btrim(document_number)) between 1 and 120), document_date date not null,
 related_sale_id uuid, original_document_id uuid references public.pronto_fiscal_documents(id), correction_reason text, file_path text,
 status text not null default 'recorded' check(status in ('recorded','under_review','validated','rejected')),
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now(),
 unique(business_id,document_type,document_number),
 foreign key(business_id,branch_id) references public.pronto_branches(business_id,id),
 foreign key(business_id,related_sale_id) references public.pronto_sales(business_id,id),
 check(document_type<>'correction' or (original_document_id is not null and length(btrim(coalesce(correction_reason,'')))>=5))
);
create index if not exists pronto_fiscal_documents_period on public.pronto_fiscal_documents(business_id,document_date desc);
alter table public.pronto_fiscal_settings enable row level security;
alter table public.pronto_fiscal_category_rules enable row level security;
alter table public.pronto_fiscal_documents enable row level security;
revoke all on public.pronto_fiscal_settings,public.pronto_fiscal_category_rules,public.pronto_fiscal_documents from public,anon,authenticated;
grant select on public.pronto_fiscal_settings,public.pronto_fiscal_category_rules,public.pronto_fiscal_documents to authenticated;
create policy pronto_fiscal_settings_read on public.pronto_fiscal_settings for select to authenticated using(pronto_private.member_role(business_id) in ('owner','manager','cashier','stock','finance'));
create policy pronto_fiscal_rules_read on public.pronto_fiscal_category_rules for select to authenticated using(pronto_private.member_role(business_id) in ('owner','manager','cashier','stock','finance'));
create policy pronto_fiscal_documents_read on public.pronto_fiscal_documents for select to authenticated using(pronto_private.member_role(business_id) in ('owner','manager','finance'));
create or replace function pronto_private.fiscal_settings_save(p_data jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_business uuid; v_role text; v_regime text; v_include boolean; v_effective date; v_rate integer;
 v_rules jsonb; v_rule jsonb; v_category text; v_treatment text; v_rule_rate integer; v_reason text;
begin
 if auth.uid() is null or pg_catalog.jsonb_typeof(p_data)<>'object' then raise exception 'invalid_request' using errcode='22023'; end if;
 v_business:=(p_data->>'business_id')::uuid; v_role:=pronto_private.member_role(v_business);
 if coalesce(v_role,'') not in ('owner','manager') then raise exception 'fiscal_settings_permission' using errcode='42501'; end if;
 v_regime:=coalesce(p_data->>'tax_regime','not_registered'); v_include:=coalesce((p_data->>'prices_include_vat')::boolean,true);
 v_effective:=coalesce(nullif(p_data->>'effective_from','')::date,current_date); v_rate:=coalesce((p_data->>'default_rate_bps')::integer,1600);
 v_rules:=coalesce(p_data->'category_rules','[]'::jsonb);
 if v_regime not in ('vat_registered','small_taxpayer','exempt','not_registered') or v_rate not between 0 and 3000
  or pg_catalog.jsonb_typeof(v_rules)<>'array' or pg_catalog.jsonb_array_length(v_rules)>200 then raise exception 'fiscal_settings_invalid' using errcode='22023'; end if;
 insert into public.pronto_fiscal_settings(business_id,tax_regime,prices_include_vat,effective_from,default_rate_bps,updated_by,updated_at)
 values(v_business,v_regime,v_include,v_effective,v_rate,auth.uid(),now())
 on conflict(business_id) do update set tax_regime=excluded.tax_regime,prices_include_vat=excluded.prices_include_vat,
 effective_from=excluded.effective_from,default_rate_bps=excluded.default_rate_bps,updated_by=excluded.updated_by,updated_at=now();
 delete from public.pronto_fiscal_category_rules where business_id=v_business;
 for v_rule in select value from pg_catalog.jsonb_array_elements(v_rules) loop
  v_category:=pg_catalog.btrim(v_rule->>'category'); v_treatment:=v_rule->>'treatment';
  v_rule_rate:=coalesce((v_rule->>'rate_bps')::integer,0); v_reason:=nullif(pg_catalog.btrim(v_rule->>'exemption_reason'),'');
  if length(v_category) not between 1 and 100 or v_treatment not in ('standard','reduced','exempt','out_of_scope','custom')
   or v_rule_rate not between 0 and 3000
   or (v_treatment in ('exempt','out_of_scope') and length(coalesce(v_reason,''))<3)
   or (v_treatment in ('standard','reduced','custom') and v_reason is not null) then raise exception 'fiscal_rule_invalid' using errcode='22023'; end if;
  insert into public.pronto_fiscal_category_rules(business_id,category,treatment,rate_bps,exemption_reason)
  values(v_business,v_category,v_treatment,v_rule_rate,v_reason);
 end loop;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(v_business,auth.uid(),'fiscal.settings.updated',pg_catalog.jsonb_build_object('tax_regime',v_regime,'prices_include_vat',v_include,'effective_from',v_effective));
 return pg_catalog.jsonb_build_object('saved',true,'business_id',v_business);
end $$;
revoke all on function pronto_private.fiscal_settings_save(jsonb) from public,anon,authenticated;
grant execute on function pronto_private.fiscal_settings_save(jsonb) to authenticated;
create or replace function public.pronto_fiscal_settings_save(p_data jsonb)
returns jsonb language sql volatile security invoker set search_path=''
as $$ select pronto_private.fiscal_settings_save(p_data); $$;
revoke all on function public.pronto_fiscal_settings_save(jsonb) from public,anon,authenticated;
grant execute on function public.pronto_fiscal_settings_save(jsonb) to authenticated;


-- The following blocks are consolidated from the later fiscal integration migrations.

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


-- Final SECURITY INVOKER wrappers and private helper authorization.

-- Harden fiscal helper RPCs: public RPCs remain SECURITY INVOKER.
-- Tenant/role validation lives in the private SECURITY DEFINER helpers.
create or replace function pronto_private.apply_sale_fiscal(p_sale uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare v_business uuid;v_settings record;v_snapshot jsonb;v_sale_date date;v_role text;
begin
 select s.business_id,(s.created_at at time zone 'Africa/Maputo')::date into v_business,v_sale_date
 from public.pronto_sales s where s.id=p_sale;
 if v_business is null then raise exception 'fiscal_sale_missing' using errcode='22023';end if;
 v_role:=pronto_private.member_role(v_business);
 if auth.uid() is null or coalesce(v_role,'') not in ('owner','manager','cashier') then
  raise exception 'fiscal_sale_permission' using errcode='42501';end if;
 select * into v_settings from public.pronto_fiscal_settings f where f.business_id=v_business;
 if not found or v_sale_date<v_settings.effective_from then return;end if;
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
revoke all on function pronto_private.apply_sale_fiscal(uuid) from public,anon;
grant execute on function pronto_private.apply_sale_fiscal(uuid) to authenticated;

create or replace function public.pronto_merchant_action(p_action text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path=''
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

create or replace function pronto_private.apply_return_fiscal(p_return uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare v_business uuid;v_sale uuid;v_snapshot jsonb;v_role text;
begin
 select h.business_id,h.sale_id into v_business,v_sale from public.pronto_return_headers h where h.id=p_return;
 if v_business is null then raise exception 'fiscal_return_missing' using errcode='22023';end if;
 v_role:=pronto_private.member_role(v_business);
 if auth.uid() is null or coalesce(v_role,'') not in ('owner','manager') then
  raise exception 'fiscal_return_permission' using errcode='42501';end if;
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
revoke all on function pronto_private.apply_return_fiscal(uuid) from public,anon;
grant execute on function pronto_private.apply_return_fiscal(uuid) to authenticated;

create or replace function public.pronto_return_action(p_action text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path=''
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

create or replace function pronto_private.apply_product_fiscal(p_data jsonb,p_result jsonb)
returns void language plpgsql security definer set search_path=''
as $$
declare v_business uuid;v_branch uuid;v_product uuid;v_role text;v_treatment text;v_rate integer;v_reason text;
begin
 v_business:=(p_data->>'business_id')::uuid;v_branch:=(p_data->>'branch_id')::uuid;
 v_product:=(p_data->>'product_id')::uuid;v_role:=pronto_private.member_role(v_business);
 if auth.uid() is null or coalesce(v_role,'') not in ('owner','manager') then raise exception 'fiscal_product_permission' using errcode='42501';end if;
 v_treatment:=nullif(p_data->>'fiscal_treatment','');v_rate:=nullif(p_data->>'fiscal_rate_bps','')::integer;
 v_reason:=nullif(pg_catalog.btrim(p_data->>'fiscal_exemption_reason'),'');
 if v_treatment is not null and v_treatment not in ('standard','reduced','exempt','out_of_scope','custom')
  or v_rate is not null and v_rate not between 0 and 3000
  or v_treatment in ('exempt','out_of_scope') and length(coalesce(v_reason,''))<3
  or v_treatment not in ('exempt','out_of_scope') and v_reason is not null then
  raise exception 'fiscal_product_rule_invalid' using errcode='22023';end if;
 update public.pronto_products set fiscal_treatment=v_treatment,fiscal_rate_bps=v_rate,fiscal_exemption_reason=v_reason
  where id=v_product and business_id=v_business and branch_id=v_branch and revision=(p_result->>'revision')::integer;
 if not found then raise exception 'revision_conflict' using errcode='40001';end if;
end $$;
revoke all on function pronto_private.apply_product_fiscal(jsonb,jsonb) from public,anon;
grant execute on function pronto_private.apply_product_fiscal(jsonb,jsonb) to authenticated;

create or replace function public.pronto_inventory_action(p_action text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare v_result jsonb;
begin
 v_result:=pronto_private.inventory_action(p_action,p_data);
 if p_action='product_update' and p_data ? 'fiscal_treatment' then
  perform pronto_private.apply_product_fiscal(p_data,v_result);
 end if;
 return v_result;
end $$;
revoke all on function public.pronto_inventory_action(text,jsonb) from public,anon;
grant execute on function public.pronto_inventory_action(text,jsonb) to authenticated;

create or replace function pronto_private.apply_finance_fiscal(p_action text,p_data jsonb,p_result jsonb)
returns void language plpgsql security definer set search_path=''
as $$
declare v_business uuid;v_role text;v_id uuid;v_total bigint;v_net bigint;v_vat bigint;v_deductible bigint;v_nuit text;v_doc text;
begin
 v_business:=(p_data->>'business_id')::uuid;v_role:=pronto_private.member_role(v_business);
 if auth.uid() is null or coalesce(v_role,'') not in ('owner','manager','stock','finance') then
  raise exception 'fiscal_document_permission' using errcode='42501';end if;
 if p_action='expense_add' and v_role not in ('owner','manager','finance') then
  raise exception 'expense_permission' using errcode='42501';end if;
 v_id:=case when p_action='purchase_receive' then (p_result->>'purchase_id')::uuid else (p_result->>'expense_id')::uuid end;
 if p_action='purchase_receive' then select total_cents into v_total from public.pronto_purchases where id=v_id and business_id=v_business;
 else select amount_cents into v_total from public.pronto_expenses where id=v_id and business_id=v_business;end if;
 v_net:=coalesce(nullif(p_data->>'net_amount_cents','')::bigint,v_total);
 v_vat:=coalesce(nullif(p_data->>'vat_amount_cents','')::bigint,0);
 v_deductible:=coalesce(nullif(p_data->>'deductible_vat_cents','')::bigint,0);
 v_nuit:=nullif(pg_catalog.btrim(p_data->>'supplier_nuit'),'');
 v_doc:=nullif(pg_catalog.btrim(coalesce(p_data->>'document_number',p_data->>'invoice_ref')),'');
 if v_net<0 or v_vat<0 or v_deductible<0 or v_net+v_vat<>v_total or v_deductible>v_vat
  or length(coalesce(v_doc,''))>120 or (v_nuit is not null and v_nuit !~ '^[0-9]{9}$') then
  raise exception 'fiscal_document_amounts_invalid' using errcode='22023';end if;
 if p_action='purchase_receive' then
  update public.pronto_purchases set supplier_nuit=v_nuit,document_number=v_doc,net_amount_cents=v_net,
   vat_amount_cents=v_vat,deductible_vat_cents=v_deductible where id=v_id and business_id=v_business;
 else
  update public.pronto_expenses set supplier_nuit=v_nuit,document_number=v_doc,net_amount_cents=v_net,
   vat_amount_cents=v_vat,deductible_vat_cents=v_deductible where id=v_id and business_id=v_business;
 end if;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(v_business,auth.uid(),case when p_action='purchase_receive' then 'fiscal.purchase_details' else 'fiscal.expense_details' end,
  pg_catalog.jsonb_build_object('record_id',v_id,'net_amount_cents',v_net,'vat_amount_cents',v_vat,
   'deductible_vat_cents',v_deductible,'supplier_nuit',v_nuit,'document_number',v_doc));
end $$;
revoke all on function pronto_private.apply_finance_fiscal(text,jsonb,jsonb) from public,anon;
grant execute on function pronto_private.apply_finance_fiscal(text,jsonb,jsonb) to authenticated;

create or replace function public.pronto_finance_action(p_action text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare v_result jsonb;
begin
 v_result:=pronto_private.finance_action(p_action,p_data);
 if p_action in ('purchase_receive','expense_add') then perform pronto_private.apply_finance_fiscal(p_action,p_data,v_result);end if;
 return v_result;
end $$;
revoke all on function public.pronto_finance_action(text,jsonb) from public,anon;
grant execute on function public.pronto_finance_action(text,jsonb) to authenticated;
