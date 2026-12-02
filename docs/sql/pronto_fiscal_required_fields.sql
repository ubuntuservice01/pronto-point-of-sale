-- Phase 1.5: required invoice identity and server-side fiscal field validation.
-- Conservative full-identity policy for FT/FR until AT confirms any simplified exception.
create table public.pronto_fiscal_sale_identity (
 business_id uuid not null,
 sale_id uuid not null,
 customer_name text not null check(length(btrim(customer_name)) between 2 and 200),
 customer_nuit text not null check(customer_nuit~'^[0-9]{9}$' and customer_nuit<>'000000000'),
 customer_address text not null check(length(btrim(customer_address)) between 2 and 500),
 state_purchase boolean not null default false,
 state_payment_nib text,
 zero_tax_reason text check(zero_tax_reason is null or length(btrim(zero_tax_reason)) between 5 and 500),
 updated_by uuid not null references auth.users(id) on delete restrict,
 updated_at timestamptz not null default now(),
 primary key(business_id,sale_id),
 foreign key(business_id,sale_id) references public.pronto_sales(business_id,id) on delete restrict,
 check((state_purchase and state_payment_nib~'^[0-9]{21}$') or (not state_purchase and state_payment_nib is null))
);
alter table public.pronto_fiscal_sale_identity enable row level security;
revoke all on public.pronto_fiscal_sale_identity from public,anon,authenticated,service_role;
grant select on public.pronto_fiscal_sale_identity to authenticated;
create policy fiscal_sale_identity_owner_read on public.pronto_fiscal_sale_identity for select to authenticated using ((select auth.uid()) is not null and pronto_private.member_role(business_id)='owner');
create function pronto_private.save_fiscal_sale_identity(p_business uuid,p_sale uuid,p_name text,p_nuit text,p_address text,p_state boolean,p_nib text,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s public.pronto_sales%rowtype; row_data public.pronto_fiscal_sale_identity%rowtype;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'fiscal_access_denied';end if;
 select * into s from public.pronto_sales where business_id=p_business and id=p_sale for update;
 if not found or not coalesce(pronto_private.branch_allowed(p_business,s.branch_id),false) then raise exception 'fiscal_sale_not_found';end if;
 if exists(select 1 from public.pronto_issued_fiscal_documents where business_id=p_business and related_sale_id=p_sale and document_type in ('FT','FR')) then raise exception 'fiscal_identity_already_issued';end if;
 if p_name is null or p_nuit is null or p_address is null or p_state is null or (p_state and (p_nib is null or p_nib!~'^[0-9]{21}$')) then raise exception 'fiscal_customer_identity_required';end if;
 insert into public.pronto_fiscal_sale_identity(business_id,sale_id,customer_name,customer_nuit,customer_address,state_purchase,state_payment_nib,zero_tax_reason,updated_by)
 values(p_business,p_sale,btrim(p_name),btrim(p_nuit),btrim(p_address),p_state,case when p_state then p_nib else null end,nullif(btrim(p_reason),''),auth.uid())
 on conflict(business_id,sale_id) do update set customer_name=excluded.customer_name,customer_nuit=excluded.customer_nuit,customer_address=excluded.customer_address,state_purchase=excluded.state_purchase,state_payment_nib=excluded.state_payment_nib,zero_tax_reason=excluded.zero_tax_reason,updated_by=excluded.updated_by,updated_at=now() returning * into row_data;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload) values(p_business,auth.uid(),'record.fiscal_sale_identity.save',jsonb_build_object('sale_id',p_sale,'branch_id',s.branch_id,'state_purchase',p_state));
 return to_jsonb(row_data);
end $$;
revoke all on function pronto_private.save_fiscal_sale_identity(uuid,uuid,text,text,text,boolean,text,text) from public,anon,authenticated,service_role;
grant execute on function pronto_private.save_fiscal_sale_identity(uuid,uuid,text,text,text,boolean,text,text) to authenticated;
create function public.pronto_fiscal_sale_identity_save(p_business uuid,p_sale uuid,p_name text,p_nuit text,p_address text,p_state boolean,p_nib text,p_reason text) returns jsonb language sql security invoker set search_path='' as $$select pronto_private.save_fiscal_sale_identity(p_business,p_sale,p_name,p_nuit,p_address,p_state,p_nib,p_reason)$$;
revoke all on function public.pronto_fiscal_sale_identity_save(uuid,uuid,text,text,text,boolean,text,text) from public,anon,authenticated,service_role;
grant execute on function public.pronto_fiscal_sale_identity_save(uuid,uuid,text,text,text,boolean,text,text) to authenticated;
create function pronto_private.validate_fiscal_fields(p_type text,p_seller jsonb,p_customer jsonb,p_lines jsonb,p_net bigint,p_vat bigint,p_total bigint,p_payment jsonb,p_original uuid,p_reason text) returns void language plpgsql security invoker set search_path='' as $$
declare l jsonb; n bigint:=0; v bigint:=0; t bigint:=0;
begin
 if p_type not in ('FT','FR','RC','NC','ND') or p_type is null then raise exception 'fiscal_document_type_invalid';end if;
 if coalesce(length(btrim(p_seller->>'name')),0)<2 or coalesce(length(btrim(p_seller->>'address')),0)<2 or coalesce(p_seller->>'nuit','')!~'^[0-9]{9}$' or p_seller->>'nuit'='000000000' then raise exception 'fiscal_seller_identity_incomplete';end if;
 if coalesce(length(btrim(p_customer->>'name')),0)<2 or coalesce(length(btrim(p_customer->>'address')),0)<2 or coalesce(p_customer->>'nuit','')!~'^[0-9]{9}$' or p_customer->>'nuit'='000000000' then raise exception 'fiscal_customer_identity_required';end if;
 if p_customer->>'state_purchase'='true' and coalesce(p_seller->>'nib','')!~'^[0-9]{21}$' then raise exception 'fiscal_state_nib_required';end if;
 if p_type in ('NC','ND','RC') and (p_original is null or coalesce(length(btrim(p_payment->>'original_document_number')),0)<1) then raise exception 'fiscal_original_required';end if;
 if p_type in ('NC','ND') and coalesce(length(btrim(p_reason)),0)<5 then raise exception 'fiscal_note_reason_required';end if;
 if p_lines is null or jsonb_typeof(p_lines)<>'array' then raise exception 'fiscal_lines_invalid';end if;
 if jsonb_array_length(p_lines)=0 then raise exception 'fiscal_lines_invalid';end if;
 for l in select value from jsonb_array_elements(p_lines) loop
  if coalesce(length(btrim(l->>'description')),0)=0 or l->>'qty' is null or (l->>'qty')::numeric<=0 or l->>'net_cents' is null or l->>'vat_cents' is null or l->>'total_cents' is null then raise exception 'fiscal_line_fields_missing';end if;
  if (l->>'net_cents')::bigint<0 or (l->>'vat_cents')::bigint<0 or (l->>'total_cents')::bigint<>(l->>'net_cents')::bigint+(l->>'vat_cents')::bigint then raise exception 'fiscal_line_amount_invalid';end if;
  if p_type<>'RC' then
   if l->>'rate_bps' is null or (l->>'rate_bps')::int not between 0 and 3000 or l->>'unit_price_cents' is null or (l->>'unit_price_cents')::bigint<0 then raise exception 'fiscal_line_fields_missing';end if;
   if (l->>'rate_bps')::int=0 and ((l->>'vat_cents')::bigint<>0 or coalesce(length(btrim(l->>'exemption_reason')),0)<5) then raise exception 'fiscal_zero_tax_reason_required';end if;
   if p_type in ('FT','FR') and (l->>'discount_cents' is null or (l->>'discount_cents')::bigint<0 or l->>'unit_net_price_cents' is null) then raise exception 'fiscal_line_discount_invalid';end if;
  elsif (l->>'vat_cents')::bigint<>0 or p_payment->>'settlement_only' is distinct from 'true' then raise exception 'fiscal_receipt_tax_invalid';end if;
  n:=n+(l->>'net_cents')::bigint;v:=v+(l->>'vat_cents')::bigint;t:=t+(l->>'total_cents')::bigint;
 end loop;
 if n is distinct from p_net or v is distinct from p_vat or t is distinct from p_total or n+v<>t then raise exception 'fiscal_totals_mismatch';end if;
 if p_type='FT' and (p_payment->>'amount_cents')::bigint is distinct from 0::bigint then raise exception 'fiscal_payment_invalid';end if;
 if p_type in ('FR','RC') and ((p_payment->>'amount_cents')::bigint is distinct from t or coalesce(length(btrim(p_payment->>'method')),0)=0) then raise exception 'fiscal_payment_invalid';end if;
end $$;
revoke all on function pronto_private.validate_fiscal_fields(text,jsonb,jsonb,jsonb,bigint,bigint,bigint,jsonb,uuid,text) from public,anon,authenticated,service_role;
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
  select * into identity_row from public.pronto_fiscal_sale_identity where business_id=p_business and sale_id=s.id;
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
end $function$
;
create function pronto_private.guard_fiscal_required_fields() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 perform pronto_private.validate_fiscal_fields(new.document_type,new.seller_snapshot,new.customer_snapshot,new.lines_snapshot,new.net_cents,new.vat_cents,new.total_cents,new.payment_snapshot,new.original_document_id,new.correction_reason);
 return new;
end $$;
revoke all on function pronto_private.guard_fiscal_required_fields() from public,anon,authenticated,service_role;
create trigger issued_fiscal_required_fields before insert on public.pronto_issued_fiscal_documents for each row execute function pronto_private.guard_fiscal_required_fields();
comment on table public.pronto_fiscal_sale_identity is 'Full buyer identity per sale before issue; existing sales untouched. Official issuance remains closed. Art. 27 CIVA; simplified exceptions require AT approval.';
