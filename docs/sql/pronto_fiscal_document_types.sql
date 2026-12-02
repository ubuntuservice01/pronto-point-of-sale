-- Phase 1.3: derive fiscal documents from existing sales and payments.
alter table public.pronto_issued_fiscal_documents add column payment_id uuid references public.pronto_debt_payments(id) on delete restrict, add column payment_snapshot jsonb not null default '{}'::jsonb check(jsonb_typeof(payment_snapshot)='object');
create unique index issued_fiscal_one_sale_invoice on public.pronto_issued_fiscal_documents(business_id,related_sale_id) where document_type in ('FT','FR') and related_sale_id is not null;
create unique index issued_fiscal_one_payment_receipt on public.pronto_issued_fiscal_documents(payment_id) where payment_id is not null;
create function pronto_private.fiscal_document_data(p_business uuid,p_type text,p_sale uuid,p_payment uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s public.pronto_sales%rowtype; pay public.pronto_debt_payments%rowtype; inv public.pronto_issued_fiscal_documents%rowtype; seller jsonb; customer jsonb; items jsonb; payment jsonb; net bigint; vat bigint; gross bigint; missing int; original uuid; sale_id uuid; seller_name text;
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
  payment:=jsonb_build_object('method',pay.method,'amount_cents',gross,'payment_id',pay.id,'paid_at',pay.created_at,'reference',pay.reference,'settlement_only',true);
 else
  if s.status<>'completed' or exists(select 1 from public.pronto_return_headers r where r.business_id=p_business and r.sale_id=s.id) then raise exception 'fiscal_sale_not_eligible';end if;
  if (p_type='FT' and s.method<>'credit') or (p_type='FR' and s.method='credit') then raise exception 'fiscal_payment_type_mismatch';end if;
  select jsonb_build_object('name',coalesce(nullif(ds.display_name,''),b.name),'nuit',ds.nuit,'address',coalesce(nullif(ds.address,''),b.address),'phone',coalesce(nullif(ds.phone,''),b.phone),'branch',br.name) into seller
  from public.pronto_businesses b left join public.pronto_document_settings ds on ds.business_id=b.id join public.pronto_branches br on br.id=s.branch_id and br.business_id=b.id where b.id=p_business;
  if coalesce(seller->>'nuit','') !~ '^[0-9]{9}$' or nullif(btrim(seller->>'address'),'') is null then raise exception 'fiscal_seller_identity_incomplete';end if;
  customer:=jsonb_build_object('name',coalesce(nullif(s.customer_name_snapshot,''),'Consumidor final'),'phone',s.customer_phone_snapshot,'customer_id',s.customer_id);
  if p_type='FT' and (s.customer_id is null or nullif(btrim(s.customer_name_snapshot),'') is null) then raise exception 'fiscal_credit_customer_required';end if;
  select jsonb_agg(jsonb_build_object('description',i.snapshot_name,'qty',i.qty,'unit_price_cents',i.unit_price_cents,'gross_before_discount_cents',i.line_total_cents,'net_cents',i.net_amount_cents,'vat_cents',i.vat_amount_cents,'total_cents',i.net_amount_cents+i.vat_amount_cents,'rate_bps',i.fiscal_rate_bps,'treatment',i.fiscal_treatment,'exemption_reason',i.fiscal_exemption_reason) order by i.id),
  coalesce(sum(i.net_amount_cents),0),coalesce(sum(i.vat_amount_cents),0),count(*) filter(where i.net_amount_cents is null or i.vat_amount_cents is null or i.fiscal_rate_bps is null or i.fiscal_treatment is null)
  into items,net,vat,missing from public.pronto_sale_items i where i.sale_id=s.id and i.business_id=p_business;
  gross:=s.total_cents;
  if items is null or missing<>0 or s.fiscal_snapshot is null or net is distinct from s.net_subtotal_cents or vat is distinct from s.vat_amount_cents or net+vat<>gross then raise exception 'fiscal_sale_snapshot_incomplete';end if;
  payment:=jsonb_build_object('method',s.method,'amount_cents',case when p_type='FR' then gross else 0 end,'sale_date',s.created_at,'settlement_only',false);
 end if;
 return jsonb_build_object('document_type',p_type,'business_id',p_business,'branch_id',s.branch_id,'sale_id',s.id,'payment_id',p_payment,'original_document_id',original,'seller_snapshot',seller,'customer_snapshot',customer,'lines_snapshot',items,'net_cents',net,'vat_cents',vat,'total_cents',gross,'payment_snapshot',payment,'document_date',(now() at time zone 'Africa/Maputo')::date,'currency','MZN');
end $$;
revoke all on function pronto_private.fiscal_document_data(uuid,text,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function pronto_private.fiscal_document_data(uuid,text,uuid,uuid) to authenticated;
create function public.pronto_fiscal_document_preview(p_business uuid,p_type text,p_sale uuid default null,p_payment uuid default null) returns jsonb language sql security invoker set search_path='' as $$ select pronto_private.fiscal_document_data(p_business,p_type,p_sale,p_payment)||jsonb_build_object('preview',true) $$;
revoke all on function public.pronto_fiscal_document_preview(uuid,text,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.pronto_fiscal_document_preview(uuid,text,uuid,uuid) to authenticated;
create function pronto_private.issue_fiscal_document(p_business uuid,p_type text,p_sale uuid,p_payment uuid,p_series uuid,p_key uuid) returns uuid
language plpgsql security invoker set search_path='' as $$
declare d jsonb; existing public.pronto_issued_fiscal_documents%rowtype; sid public.pronto_fiscal_series%rowtype; n bigint; result uuid; branch uuid; sale uuid;
begin
 if p_key is null or p_series is null or auth.uid() is null then raise exception 'fiscal_issue_request_invalid';end if;
 -- Lock per business/request for safe replay; sale/payment uniqueness remains enforced by indexes.
 perform pg_advisory_xact_lock(hashtextextended(p_business::text||':'||p_key::text,0));
 select * into existing from public.pronto_issued_fiscal_documents where business_id=p_business and idempotency_key=p_key;
 if found then
  if coalesce(pronto_private.member_role(p_business),'') not in ('owner','manager','finance','cashier') or not coalesce(pronto_private.branch_allowed(p_business,existing.branch_id),false) then raise exception 'fiscal_access_denied';end if;
  if existing.document_type<>p_type or existing.series_id<>p_series or (p_type='RC' and (existing.payment_id is distinct from p_payment or p_sale is not null)) or (p_type<>'RC' and (existing.related_sale_id is distinct from p_sale or p_payment is not null)) then raise exception 'fiscal_idempotency_conflict';end if;
  return existing.id;
 end if;
 d:=pronto_private.fiscal_document_data(p_business,p_type,p_sale,p_payment);
 branch:=(d->>'branch_id')::uuid;sale:=(d->>'sale_id')::uuid;
 perform 1 from public.pronto_sales where business_id=p_business and id=sale for update;
 d:=pronto_private.fiscal_document_data(p_business,p_type,p_sale,p_payment);
 select * into sid from public.pronto_fiscal_series where id=p_series and business_id=p_business and document_type=p_type;
 if not found then raise exception 'fiscal_series_unavailable';end if;
 n:=pronto_private.next_fiscal_number(p_business,p_series,branch,p_type);
 insert into public.pronto_issued_fiscal_documents(business_id,branch_id,series_id,document_type,series_code,sequence_number,document_date,issued_by,related_sale_id,original_document_id,idempotency_key,seller_snapshot,customer_snapshot,lines_snapshot,net_cents,vat_cents,total_cents,payment_id,payment_snapshot)
 values(p_business,branch,p_series,p_type,sid.series_code,n,(d->>'document_date')::date,auth.uid(),sale,(d->>'original_document_id')::uuid,p_key,d->'seller_snapshot',d->'customer_snapshot',d->'lines_snapshot',(d->>'net_cents')::bigint,(d->>'vat_cents')::bigint,(d->>'total_cents')::bigint,p_payment,d->'payment_snapshot') returning id into result;
 return result;
end $$;
revoke all on function pronto_private.issue_fiscal_document(uuid,text,uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;
comment on function pronto_private.issue_fiscal_document(uuid,text,uuid,uuid,uuid,uuid) is 'Internal issuance only; no public endpoint until fiscal validation. Receipts settle existing credit invoices, not additional revenue or VAT.';
