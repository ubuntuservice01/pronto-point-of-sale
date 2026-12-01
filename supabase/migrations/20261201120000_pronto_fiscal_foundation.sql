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
