-- Phase 3: fiscal rules and precision. Gross-price checkout remains unchanged.
create function pronto_private.fiscal_discount_share(p_discount bigint,p_total numeric,p_cumulative numeric,p_line bigint) returns bigint
language sql immutable security invoker set search_path='' as $$
 select case when p_total=0 then 0 else (floor(p_discount::numeric*p_cumulative/p_total)-floor(p_discount::numeric*(p_cumulative-p_line)/p_total))::bigint end
$$;
revoke all on function pronto_private.fiscal_discount_share(bigint,numeric,numeric,bigint) from public,anon,authenticated,service_role;
grant execute on function pronto_private.fiscal_discount_share(bigint,numeric,numeric,bigint) to authenticated;
CREATE OR REPLACE FUNCTION pronto_private.apply_sale_fiscal(p_sale uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_business uuid;v_branch uuid;v_settings record;v_snapshot jsonb;v_sale_date date;v_role text;
begin
 select s.business_id,s.branch_id,(s.created_at at time zone 'Africa/Maputo')::date into v_business,v_branch,v_sale_date
 from public.pronto_sales s where s.id=p_sale;
 if v_business is null then raise exception 'fiscal_sale_missing' using errcode='22023';end if;
 perform pronto_private.require_branch(v_business,v_branch); v_role:=pronto_private.member_role(v_business);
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
 ), cumulative as (
  select *,sum(line_total_cents::numeric) over(order by rn rows unbounded preceding) as cumulative_gross from source
 ), discounts as (
  select *,case when gross_subtotal=0 then 0 else
   pronto_private.fiscal_discount_share(discount_cents,gross_subtotal,cumulative_gross,line_total_cents) end discount_share
  from cumulative
 ), rated as (
  select *,coalesce(product_treatment,category_treatment,'standard') treatment,
   case when v_settings.tax_regime<>'vat_registered' then 0
    when coalesce(product_treatment,category_treatment,'standard') in ('exempt','out_of_scope') then 0
    else case when product_treatment is not null then coalesce(product_rate,v_settings.default_rate_bps)
     else coalesce(category_rate,v_settings.default_rate_bps) end end rate_bps,
   case when product_treatment is not null then product_reason else category_reason end reason from discounts
 ), calculated as (
  select *,greatest(0,line_total_cents-discount_share) discounted_gross,
   case when rate_bps=0 then greatest(0,line_total_cents-discount_share)
    else round(greatest(0,line_total_cents-discount_share)::numeric*10000/(10000+rate_bps))::bigint end net_cents
  from rated
 ), updated as (
  update public.pronto_sale_items i set net_amount_cents=c.net_cents,vat_amount_cents=c.discounted_gross-c.net_cents,
   fiscal_rate_bps=c.rate_bps,fiscal_treatment=c.treatment,fiscal_exemption_reason=c.reason
  from calculated c where i.id=c.id
  returning i.net_amount_cents,i.vat_amount_cents,i.product_id,i.id,i.fiscal_treatment,i.fiscal_rate_bps,i.fiscal_exemption_reason
 )
 select pg_catalog.jsonb_build_object('tax_regime',v_settings.tax_regime,'prices_include_vat',v_settings.prices_include_vat,
  'effective_from',v_settings.effective_from,'lines',coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
   'product_id',u.product_id,'net_cents',u.net_amount_cents,'vat_cents',u.vat_amount_cents,
   'treatment',u.fiscal_treatment,'rate_bps',u.fiscal_rate_bps,'exemption_reason',u.fiscal_exemption_reason
  ) order by u.product_id,u.id),'[]'::jsonb)) into v_snapshot from updated u;
 update public.pronto_sales set
  net_subtotal_cents=coalesce((select sum(net_amount_cents) from public.pronto_sale_items where sale_id=p_sale and business_id=v_business),0),
  vat_amount_cents=coalesce((select sum(vat_amount_cents) from public.pronto_sale_items where sale_id=p_sale and business_id=v_business),0),
  fiscal_snapshot=v_snapshot where id=p_sale and business_id=v_business;
end $function$
;
CREATE OR REPLACE FUNCTION pronto_private.apply_finance_fiscal(p_action text, p_data jsonb, p_result jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_business uuid;v_branch uuid;v_role text;v_id uuid;v_total bigint;v_net bigint;v_vat bigint;v_deductible bigint;v_nuit text;v_doc text;
begin
 v_business:=(p_data->>'business_id')::uuid;v_branch:=(p_data->>'branch_id')::uuid;perform pronto_private.require_branch(v_business,v_branch);v_role:=pronto_private.member_role(v_business);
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
 if v_total is null or v_net<0 or v_vat<0 or v_deductible<0 or v_net+v_vat<>v_total or v_deductible>v_vat
  or (v_deductible>0 and (v_nuit is null or v_doc is null)) or length(coalesce(v_doc,''))>120 or (v_nuit is not null and v_nuit !~ '^[0-9]{9}$') then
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
end $function$
;
create table public.pronto_fiscal_rule_history(
 id uuid primary key default gen_random_uuid(),business_id uuid not null,scope text not null check(scope in ('settings','category','product')),record_key text not null,action text not null check(action in ('INSERT','UPDATE','DELETE')),before_state jsonb,after_state jsonb,actor_id uuid,changed_at timestamptz not null default now()
);
create index pronto_fiscal_rule_history_scope_idx on public.pronto_fiscal_rule_history(business_id,changed_at desc,id);
alter table public.pronto_fiscal_rule_history enable row level security;
revoke all on public.pronto_fiscal_rule_history from public,anon,authenticated,service_role;
grant select on public.pronto_fiscal_rule_history to authenticated;
create policy fiscal_rule_history_owner on public.pronto_fiscal_rule_history for select to authenticated using(pronto_private.member_role(business_id)='owner');
create trigger fiscal_rule_history_immutable before update or delete on public.pronto_fiscal_rule_history for each row execute function pronto_private.guard_gl_posted();
create trigger fiscal_rule_history_no_truncate before truncate on public.pronto_fiscal_rule_history for each statement execute function pronto_private.guard_gl_posted();
create function pronto_private.track_fiscal_rule() returns trigger language plpgsql security definer set search_path='' as $$
declare old_row jsonb;new_row jsonb;scope_name text;key_name text;business uuid;
begin
 if tg_op<>'INSERT' then old_row:=to_jsonb(old);end if;
 if tg_op<>'DELETE' then new_row:=to_jsonb(new);end if;
 business:=coalesce(new_row->>'business_id',old_row->>'business_id')::uuid;
 if tg_table_name='pronto_products' then
  scope_name:='product';key_name:=coalesce(new_row->>'id',old_row->>'id');
  if old_row is not null then old_row:=jsonb_build_object('treatment',old_row->'fiscal_treatment','rate_bps',old_row->'fiscal_rate_bps','reason',old_row->'fiscal_exemption_reason','category',old_row->'category');end if;
  if new_row is not null then new_row:=jsonb_build_object('treatment',new_row->'fiscal_treatment','rate_bps',new_row->'fiscal_rate_bps','reason',new_row->'fiscal_exemption_reason','category',new_row->'category');end if;
 elsif tg_table_name='pronto_fiscal_settings' then scope_name:='settings';key_name:=business::text;old_row:=old_row-'updated_at'-'updated_by';new_row:=new_row-'updated_at'-'updated_by';
 else scope_name:='category';key_name:=coalesce(new_row->>'category',old_row->>'category');old_row:=old_row-'updated_at'-'id';new_row:=new_row-'updated_at'-'id';end if;
 if old_row is distinct from new_row then
 insert into public.pronto_fiscal_rule_history(business_id,scope,record_key,action,before_state,after_state,actor_id) values(business,scope_name,key_name,tg_op,old_row,new_row,auth.uid());end if;
 return null;
end $$;
revoke all on function pronto_private.track_fiscal_rule() from public,anon,authenticated,service_role;
create trigger track_fiscal_settings after insert or update or delete on public.pronto_fiscal_settings for each row execute function pronto_private.track_fiscal_rule();
create trigger track_fiscal_category after insert or update or delete on public.pronto_fiscal_category_rules for each row execute function pronto_private.track_fiscal_rule();
create trigger track_fiscal_product after update of fiscal_treatment,fiscal_rate_bps,fiscal_exemption_reason,category on public.pronto_products for each row execute function pronto_private.track_fiscal_rule();
create function pronto_private.guard_product_tax_rule() returns trigger language plpgsql set search_path='' as $$
begin
 if new.fiscal_treatment is null then
  if new.fiscal_rate_bps is not null or new.fiscal_exemption_reason is not null then raise exception 'fiscal_product_inherit_requires_empty_rule';end if;
 elsif new.fiscal_treatment in ('exempt','out_of_scope') then
  if coalesce(new.fiscal_rate_bps,0)<>0 or length(btrim(coalesce(new.fiscal_exemption_reason,'')))<3 then raise exception 'fiscal_product_exemption_requires_zero_and_basis';end if;
 elsif new.fiscal_treatment in ('reduced','custom') then
  if new.fiscal_rate_bps is null or new.fiscal_rate_bps<=0 or new.fiscal_exemption_reason is not null then raise exception 'fiscal_product_explicit_rate_required';end if;
 elsif new.fiscal_exemption_reason is not null then raise exception 'fiscal_product_taxable_reason_invalid';end if;
 return new;
end $$;
revoke all on function pronto_private.guard_product_tax_rule() from public,anon,authenticated,service_role;
create trigger fiscal_product_rule_guard before insert or update of fiscal_treatment,fiscal_rate_bps,fiscal_exemption_reason on public.pronto_products for each row execute function pronto_private.guard_product_tax_rule();
comment on table public.pronto_fiscal_rule_history is 'Append-only rule change history, owner scoped. Existing historical sales and documents are not rewritten.';
