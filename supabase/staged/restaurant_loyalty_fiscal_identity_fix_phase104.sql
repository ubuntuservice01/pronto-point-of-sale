-- Fix ambiguous PL/pgSQL sale_id lookup identified by full schema integration test.
-- Preserve existing authorization, fiscal numbering and immutable document snapshots.
CREATE OR REPLACE FUNCTION pronto_private.fiscal_document_data(p_business uuid, p_type text, p_sale uuid, p_payment uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.pronto_sales%rowtype; pay public.pronto_debt_payments%rowtype; inv public.pronto_issued_fiscal_documents%rowtype; seller jsonb; customer jsonb; items jsonb; payment jsonb; net bigint; vat bigint; gross bigint; missing int; original uuid; sale_id uuid; seller_name text; identity_row public.pronto_fiscal_sale_identity%rowtype;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'') not in ('owner','manager','finance','cashier') then raise exception 'fiscal_access_denied';end if;
 if p_type not in ('FT','FR','RC') or p_type is null then raise exception 'fiscal_document_type_invalid';end if;
 if p_type='RC' then
  if p_payment is null or p_sale is not null then raise exception 'fiscal_payment_required';end if;
  select * into pay from public.pronto_debt_payments where id=p_payment and business_id=p_business;
  if not found then raise exception 'fiscal_payment_not_found';end if;
  select d.sale_id into sale_id from public.pronto_debts d where d.id=pay.debt_id and d.business_id=p_business;
 else
  if p_sale is null or p_payment is not null then raise exception 'fiscal_sale_required';end if;
  sale_id:=p_sale;
 end if;
 select * into s from public.pronto_sales where id=sale_id and business_id=p_business;
 if not found or not coalesce(pronto_private.branch_allowed(p_business,s.branch_id),false) then raise exception 'fiscal_sale_not_found';end if;
 if p_type='RC' then
  select * into inv from public.pronto_issued_fiscal_documents where business_id=p_business and related_sale_id=s.id and document_type='FT';
  if not found then raise exception 'fiscal_receipt_invoice_required';end if;
  seller:=inv.seller_snapshot;customer:=inv.customer_snapshot;original:=inv.id;
  gross:=pay.amount_cents;net:=gross;vat:=0;
  items:=jsonb_build_array(jsonb_build_object('description','Liquidação da factura '||inv.document_number,'qty',1,'net_cents',net,'vat_cents',0,'total_cents',gross));
  payment:=jsonb_build_object('method',pay.method,'amount_cents',gross,'payment_id',pay.id,'paid_at',pay.created_at,'reference',pay.reference,'settlement_only',true,'original_document_number',inv.document_number);
 else
  if s.status<>'completed' or exists(select 1 from public.pronto_return_headers r where r.business_id=p_business and r.sale_id=s.id) then raise exception 'fiscal_sale_not_eligible';end if;
  if (p_type='FT' and s.method<>'credit') or (p_type='FR' and s.method='credit') then raise exception 'fiscal_payment_type_mismatch';end if;
  select jsonb_build_object('name',b.name,'trade_name',ds.display_name,'nuit',ds.nuit,'address',coalesce(nullif(ds.address,''),b.address),'phone',coalesce(nullif(ds.phone,''),b.phone),'branch',br.name) into seller
  from public.pronto_businesses b left join public.pronto_document_settings ds on ds.business_id=b.id join public.pronto_branches br on br.id=s.branch_id and br.business_id=b.id where b.id=p_business;
  if coalesce(seller->>'nuit','') !~ '^[0-9]{9}$' or nullif(btrim(seller->>'address'),'') is null then raise exception 'fiscal_seller_identity_incomplete';end if;
  select fi.* into identity_row from public.pronto_fiscal_sale_identity fi where fi.business_id=p_business and fi.sale_id=s.id;
  if not found then raise exception 'fiscal_customer_identity_required';end if;
  customer:=jsonb_build_object('name',identity_row.customer_name,'nuit',identity_row.customer_nuit,'address',identity_row.customer_address,'phone',s.customer_phone_snapshot,'customer_id',s.customer_id,'state_purchase',identity_row.state_purchase);
  if identity_row.state_purchase then seller:=seller||jsonb_build_object('nib',identity_row.state_payment_nib);end if;
  if p_type='FT' and (s.customer_id is null or nullif(btrim(s.customer_name_snapshot),'') is null) then raise exception 'fiscal_credit_customer_required';end if;
  select jsonb_agg(jsonb_build_object('description',i.snapshot_name,'qty',i.qty,'unit_price_cents',i.unit_price_cents,'gross_before_discount_cents',i.line_total_cents,'discount_cents',i.line_total_cents-i.net_amount_cents-i.vat_amount_cents,'unit_net_price_cents',round(i.net_amount_cents::numeric/i.qty,4),'net_cents',i.net_amount_cents,'vat_cents',i.vat_amount_cents,'total_cents',i.net_amount_cents+i.vat_amount_cents,'rate_bps',i.fiscal_rate_bps,'treatment',i.fiscal_treatment,'exemption_reason',case when i.fiscal_rate_bps=0 then coalesce(nullif(btrim(i.fiscal_exemption_reason),''),identity_row.zero_tax_reason) else i.fiscal_exemption_reason end) order by i.id),
  coalesce(sum(i.net_amount_cents),0),coalesce(sum(i.vat_amount_cents),0),count(*) filter(where i.net_amount_cents is null or i.vat_amount_cents is null or i.fiscal_rate_bps is null or i.fiscal_treatment is null)
  into items,net,vat,missing from public.pronto_sale_items i where i.sale_id=s.id and i.business_id=p_business;
  gross:=s.total_cents;
  if items is null or missing<>0 or s.fiscal_snapshot is null or net is distinct from s.net_subtotal_cents or vat is distinct from s.vat_amount_cents or net+vat<>gross then raise exception 'fiscal_sale_snapshot_incomplete';end if;
  payment:=jsonb_build_object('method',s.method,'amount_cents',case when p_type='FR' then gross else 0 end,'sale_date',s.created_at,'discount_cents',s.discount_cents,'tax_regime',s.fiscal_snapshot->>'tax_regime','prices_include_vat',s.fiscal_snapshot->'prices_include_vat','settlement_only',false);
 end if;
 perform pronto_private.validate_fiscal_fields(p_type,seller,customer,items,net,vat,gross,payment,original,null);
 return jsonb_build_object('document_type',p_type,'business_id',p_business,'branch_id',s.branch_id,'sale_id',s.id,'payment_id',p_payment,'original_document_id',original,'seller_snapshot',seller,'customer_snapshot',customer,'lines_snapshot',items,'net_cents',net,'vat_cents',vat,'total_cents',gross,'payment_snapshot',payment,'document_date',(now() at time zone 'Africa/Maputo')::date,'currency','MZN');
end $function$;
