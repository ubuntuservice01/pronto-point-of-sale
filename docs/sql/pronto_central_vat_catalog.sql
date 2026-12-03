-- 7.2: central VAT rate catalogue. No fiscal release or fictitious transactions.
-- Reference: Law 22/2022, art. 17 and 17-A; legal applicability requires review.
lock table public.pronto_fiscal_settings,public.pronto_fiscal_category_rules,public.pronto_products in share row exclusive mode;
create table pronto_private.vat_catalog_revisions(
 revision bigint generated always as identity primary key,
 treatment text not null check(treatment in ('standard','reduced','exempt','out_of_scope')),
 rate_bps integer not null check(rate_bps between 0 and 3000),
 effective_from date not null,
 legal_reference text not null check(length(btrim(legal_reference)) between 3 and 500),
 scope_note text not null check(length(btrim(scope_note)) between 10 and 1000),
 actor_id uuid,
 recorded_at timestamptz not null default clock_timestamp(),
 unique(treatment,effective_from),
 check((treatment in ('exempt','out_of_scope') and rate_bps=0) or (treatment in ('standard','reduced') and rate_bps>0))
);
alter table pronto_private.vat_catalog_revisions enable row level security;
revoke all on pronto_private.vat_catalog_revisions from public,anon,authenticated,service_role;
revoke all on sequence pronto_private.vat_catalog_revisions_revision_seq from public,anon,authenticated,service_role;
create trigger vat_catalog_immutable before update or delete on pronto_private.vat_catalog_revisions for each row execute function pronto_private.guard_gl_posted();
create trigger vat_catalog_no_truncate before truncate on pronto_private.vat_catalog_revisions for each statement execute function pronto_private.guard_gl_posted();
insert into pronto_private.vat_catalog_revisions(treatment,rate_bps,effective_from,legal_reference,scope_note) values
('standard',1600,'2023-01-01','Lei n.º 22/2022 de 28 de Dezembro, Código do IVA, art. 17','Taxa geral de referência. Confirmar incidência e legislação vigente; não é autorização fiscal.'),
('reduced',500,'2023-01-01','Lei n.º 22/2022 de 28 de Dezembro, Código do IVA, art. 17-A','Apenas operações especificamente previstas na lei. Não aplicar a qualquer categoria por escolha comercial.'),
('exempt',0,'2023-01-01','Código do IVA, Lei n.º 32/2007 e alterações; disposição específica aplicável','Isenção é tratamento distinto; exigir fundamento legal específico por produto/categoria. Zero técnico não é taxa geral.'),
('out_of_scope',0,'2023-01-01','Código do IVA, Lei n.º 32/2007 e alterações; regras de incidência','Fora do âmbito exige fundamento específico. Não equivale a isenção nem a taxa reduzida.');
create function pronto_private.assert_central_vat_rule(p_treatment text,p_rate integer,p_reason text,p_day date) returns void
language plpgsql stable security definer set search_path='' as $$
declare allowed integer;
begin
 if p_day is null or p_treatment is null or p_treatment not in ('standard','reduced','exempt','out_of_scope') then raise exception 'vat_catalog_treatment_not_allowed' using errcode='22023';end if;
 select rate_bps into allowed from pronto_private.vat_catalog_revisions where treatment=p_treatment and effective_from<=p_day order by effective_from desc limit 1;
 if not found or p_rate is distinct from allowed then raise exception 'vat_catalog_rate_not_allowed' using errcode='22023';end if;
 if p_treatment in ('exempt','out_of_scope') then
  if length(btrim(coalesce(p_reason,'')))<3 then raise exception 'vat_catalog_legal_basis_required' using errcode='22023';end if;
 elsif p_reason is not null then raise exception 'vat_catalog_taxable_basis_invalid' using errcode='22023';end if;
end $$;
revoke all on function pronto_private.assert_central_vat_rule(text,integer,text,date) from public,anon,authenticated,service_role;
create function pronto_private.guard_central_vat_settings() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform pronto_private.assert_central_vat_rule('standard',new.default_rate_bps,null,greatest(new.effective_from,(now() at time zone 'Africa/Maputo')::date));
 return new;
end $$;
create function pronto_private.guard_central_vat_category() returns trigger
language plpgsql security definer set search_path='' as $$
declare effective date;
begin
 select effective_from into effective from public.pronto_fiscal_settings where business_id=new.business_id;
 perform pronto_private.assert_central_vat_rule(new.treatment,new.rate_bps,new.exemption_reason,greatest(coalesce(effective,(now() at time zone 'Africa/Maputo')::date),(now() at time zone 'Africa/Maputo')::date));
 return new;
end $$;
create function pronto_private.guard_central_vat_product() returns trigger
language plpgsql security definer set search_path='' as $$
declare effective date; rate integer;
begin
 if new.fiscal_treatment is null then return new;end if;
 select effective_from into effective from public.pronto_fiscal_settings where business_id=new.business_id;
 effective:=greatest(coalesce(effective,(now() at time zone 'Africa/Maputo')::date),(now() at time zone 'Africa/Maputo')::date);
 rate:=new.fiscal_rate_bps;
 if rate is null and new.fiscal_treatment in ('standard','exempt','out_of_scope') then
  select rate_bps into rate from pronto_private.vat_catalog_revisions where treatment=new.fiscal_treatment and effective_from<=effective order by effective_from desc limit 1;
 end if;
 perform pronto_private.assert_central_vat_rule(new.fiscal_treatment,rate,new.fiscal_exemption_reason,effective);
 return new;
end $$;
revoke all on function pronto_private.guard_central_vat_settings(),pronto_private.guard_central_vat_category(),pronto_private.guard_central_vat_product() from public,anon,authenticated,service_role;
create trigger central_vat_settings_guard before insert or update of default_rate_bps,effective_from on public.pronto_fiscal_settings for each row execute function pronto_private.guard_central_vat_settings();
create trigger central_vat_category_guard before insert or update of treatment,rate_bps,exemption_reason,business_id on public.pronto_fiscal_category_rules for each row execute function pronto_private.guard_central_vat_category();
create trigger central_vat_product_guard before insert or update of fiscal_treatment,fiscal_rate_bps,fiscal_exemption_reason,business_id on public.pronto_products for each row execute function pronto_private.guard_central_vat_product();
-- Fail migration rather than silently rewriting existing configurations.
do $$begin
 if exists(select 1 from public.pronto_fiscal_settings) or exists(select 1 from public.pronto_fiscal_category_rules) or exists(select 1 from public.pronto_products where fiscal_treatment is not null) then raise exception 'vat_catalog_existing_configuration_review_required';end if;
end $$;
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
 perform pronto_private.assert_central_vat_rule('standard',v_settings.default_rate_bps,null,v_sale_date);
 -- Validate current classification against dated catalogue before calculating the snapshot.
 perform pronto_private.assert_central_vat_rule(coalesce(p.fiscal_treatment,r.treatment,'standard'),
   case when p.fiscal_treatment is not null then coalesce(p.fiscal_rate_bps,case when p.fiscal_treatment in ('exempt','out_of_scope') then 0 else v_settings.default_rate_bps end) else coalesce(r.rate_bps,v_settings.default_rate_bps) end,
   case when p.fiscal_treatment is not null then p.fiscal_exemption_reason else r.exemption_reason end,v_sale_date)
 from public.pronto_sale_items i join public.pronto_products p on p.id=i.product_id and p.business_id=i.business_id
 left join public.pronto_fiscal_category_rules r on r.business_id=i.business_id and r.category=p.category
 where i.sale_id=p_sale and i.business_id=v_business;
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
end $function$;
CREATE OR REPLACE FUNCTION pronto_private.normalize_net_product_price(p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b uuid;branch uuid;s public.pronto_fiscal_settings%rowtype;r public.pronto_fiscal_category_rules%rowtype; t text;rate int;net bigint;
begin
 b:=(p_data->>'business_id')::uuid;branch:=(p_data->>'branch_id')::uuid;
 if auth.uid() is null or coalesce(pronto_private.member_role(b),'') not in ('owner','manager') then raise exception 'fiscal_product_permission';end if;
 perform pronto_private.require_branch(b,branch);
 select * into s from public.pronto_fiscal_settings where business_id=b;
 if not found or s.effective_from>(now() at time zone 'Africa/Maputo')::date then raise exception 'fiscal_settings_active_required';end if;
 select * into r from public.pronto_fiscal_category_rules where business_id=b and category=p_data->>'category';
 t:=coalesce(nullif(p_data->>'fiscal_treatment',''),r.treatment,'standard');
 rate:=case when s.tax_regime<>'vat_registered' or t in ('exempt','out_of_scope') then 0 when nullif(p_data->>'fiscal_treatment','') is not null then coalesce((p_data->>'fiscal_rate_bps')::int,s.default_rate_bps) else coalesce(r.rate_bps,s.default_rate_bps) end;
 perform pronto_private.assert_central_vat_rule('standard',s.default_rate_bps,null,(now() at time zone 'Africa/Maputo')::date);
 perform pronto_private.assert_central_vat_rule(t,
  case when t in ('exempt','out_of_scope') then 0 when nullif(p_data->>'fiscal_treatment','') is not null then coalesce((p_data->>'fiscal_rate_bps')::int,s.default_rate_bps) else coalesce(r.rate_bps,s.default_rate_bps) end,
  case when nullif(p_data->>'fiscal_treatment','') is not null then nullif(btrim(p_data->>'fiscal_exemption_reason'),'') else r.exemption_reason end,(now() at time zone 'Africa/Maputo')::date);
 net:=(p_data->>'price_cents')::bigint;
 return (p_data-'price_excludes_vat')||jsonb_build_object('price_cents',pronto_private.fiscal_gross_price(net,rate));
end $function$;
create function pronto_private.vat_catalog_read(p_admin boolean default false) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'Africa/Maputo')::date; active jsonb; history jsonb; latest bigint;
begin
 if auth.uid() is null or p_admin is null or (p_admin and not pronto_private.is_ubuntu_super_admin()) then raise exception 'admin_required' using errcode='42501';end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.treatment),'[]'::jsonb) into active from (select distinct on(treatment) revision,treatment,rate_bps,effective_from,legal_reference,scope_note from pronto_private.vat_catalog_revisions where effective_from<=today order by treatment,effective_from desc)x;
 select coalesce(max(revision),0) into latest from pronto_private.vat_catalog_revisions;
 if p_admin then select coalesce(jsonb_agg(to_jsonb(x) order by x.revision desc),'[]'::jsonb) into history from (select revision,treatment,rate_bps,effective_from,legal_reference,scope_note,actor_id,recorded_at from pronto_private.vat_catalog_revisions order by revision desc limit 100)x;
 else select coalesce(jsonb_agg(to_jsonb(x) order by x.effective_from,x.treatment),'[]'::jsonb) into history from (select revision,treatment,rate_bps,effective_from,legal_reference,scope_note from pronto_private.vat_catalog_revisions where effective_from>today order by effective_from,treatment limit 100)x;end if;
 return jsonb_build_object('as_of',today,'active',active,'history',history,'revision',latest);
end $$;
create function pronto_private.vat_catalog_schedule(p_expected bigint,p_treatment text,p_rate integer,p_effective date,p_reference text,p_scope text) returns bigint
language plpgsql security definer set search_path='' as $$
declare latest bigint; inserted bigint;
begin
 if auth.uid() is null or not pronto_private.is_ubuntu_super_admin() then raise exception 'admin_required' using errcode='42501';end if;
 if p_expected is null or p_treatment is null or p_treatment not in ('standard','reduced','exempt','out_of_scope') or p_rate is null or p_rate not between 0 and 3000 or ((p_treatment in ('exempt','out_of_scope'))<>(p_rate=0)) or p_effective is null or p_effective<=(now() at time zone 'Africa/Maputo')::date or p_reference is null or length(btrim(p_reference)) not between 3 and 500 or p_scope is null or length(btrim(p_scope)) not between 10 and 1000 then raise exception 'vat_catalog_invalid';end if;
 perform pg_advisory_xact_lock(915042604);
 select coalesce(max(revision),0) into latest from pronto_private.vat_catalog_revisions;
 if latest<>p_expected then raise exception 'vat_catalog_revision_conflict' using errcode='40001';end if;
 if exists(select 1 from pronto_private.vat_catalog_revisions where treatment=p_treatment and effective_from>=p_effective) then raise exception 'vat_catalog_date_conflict';end if;
 insert into pronto_private.vat_catalog_revisions(treatment,rate_bps,effective_from,legal_reference,scope_note,actor_id) values(p_treatment,p_rate,p_effective,btrim(p_reference),btrim(p_scope),auth.uid()) returning revision into inserted;
 return inserted;
end $$;
revoke all on function pronto_private.vat_catalog_read(boolean),pronto_private.vat_catalog_schedule(bigint,text,integer,date,text,text) from public,anon,authenticated,service_role;
grant execute on function pronto_private.vat_catalog_read(boolean),pronto_private.vat_catalog_schedule(bigint,text,integer,date,text,text) to authenticated;
create function public.pronto_vat_catalog_read(p_admin boolean default false) returns jsonb language sql stable security invoker set search_path='' as $$select pronto_private.vat_catalog_read(p_admin)$$;
create function public.pronto_vat_catalog_schedule(p_expected bigint,p_treatment text,p_rate integer,p_effective date,p_reference text,p_scope text) returns bigint language sql security invoker set search_path='' as $$select pronto_private.vat_catalog_schedule(p_expected,p_treatment,p_rate,p_effective,p_reference,p_scope)$$;
revoke all on function public.pronto_vat_catalog_read(boolean),public.pronto_vat_catalog_schedule(bigint,text,integer,date,text,text) from public,anon,authenticated,service_role;
grant execute on function public.pronto_vat_catalog_read(boolean),public.pronto_vat_catalog_schedule(bigint,text,integer,date,text,text) to authenticated;
