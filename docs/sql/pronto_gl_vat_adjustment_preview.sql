create or replace function public.pronto_gl_vat_assessment(p_business uuid,p_month date) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare first_day date; last_day date; settings public.pronto_fiscal_settings%rowtype; docs jsonb; rates jsonb; deductions jsonb; result jsonb; sales numeric; nd numeric; nc numeric; purchases numeric; expenses numeric; reversals numeric; missing_docs bigint; missing_inputs bigint; missing_sales bigint; duplicates bigint; receipt_count bigint; doc_count bigint; input_count bigint; ledger_output numeric; active_config boolean;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'gl_access_denied';end if;
 if p_month is null or p_month<>date_trunc('month',p_month::timestamp)::date then raise exception 'vat_month_invalid';end if;
 first_day:=p_month;last_day:=(p_month+interval '1 month - 1 day')::date;
 select * into settings from public.pronto_fiscal_settings where business_id=p_business;
 if not found or settings.tax_regime<>'vat_registered' or settings.effective_from>first_day then raise exception 'vat_normal_regime_required';end if;
 with d as (
  select f.* from public.pronto_issued_fiscal_documents f where f.business_id=p_business and f.document_date between first_day and last_day
 ), k as (
  select count(*) filter(where document_type<>'RC') doc_count,count(*) filter(where document_type='RC') receipt_count,
   coalesce(sum(vat_cents::numeric) filter(where document_type in ('FT','FR')),0) sales,
   coalesce(sum(vat_cents::numeric) filter(where document_type='ND'),0) nd,
   coalesce(sum(vat_cents::numeric) filter(where document_type='NC'),0) nc,
   count(*) filter(where document_type<>'RC' and not exists(select 1 from public.pronto_gl_entries e where e.business_id=p_business and e.source_document_id=d.id)) missing_docs from d
 )
 select k.doc_count,k.receipt_count,k.sales,k.nd,k.nc,k.missing_docs into doc_count,receipt_count,sales,nd,nc,missing_docs from k;
 select coalesce(jsonb_agg(jsonb_build_object('type',x.document_type,'count',x.n,'base_cents',x.net::text,'vat_cents',x.vat::text,'gross_cents',x.total::text) order by x.document_type),'[]'::jsonb) into docs
 from (select document_type,count(*) n,sum(net_cents::numeric) net,sum(vat_cents::numeric) vat,sum(total_cents::numeric) total from public.pronto_issued_fiscal_documents where business_id=p_business and document_date between first_day and last_day and document_type in ('FT','FR','NC','ND') group by document_type) x;
 select coalesce(jsonb_agg(jsonb_build_object('type',x.typ,'rate_bps',x.rate,'treatment',x.treatment,'base_cents',x.net::text,'vat_cents',x.vat::text) order by x.typ,x.rate,x.treatment),'[]'::jsonb) into rates
 from (select f.document_type typ,coalesce(l->>'rate_bps','unknown') rate,coalesce(l->>'treatment','unknown') treatment,sum((l->>'net_cents')::numeric) net,sum((l->>'vat_cents')::numeric) vat from public.pronto_issued_fiscal_documents f cross join lateral jsonb_array_elements(f.lines_snapshot) l where f.business_id=p_business and f.document_date between first_day and last_day and f.document_type in ('FT','FR','NC','ND') group by 1,2,3) x;
 with v as (
  select e.source_kind,l.account_code,sum(l.debit_cents::numeric) d,sum(l.credit_cents::numeric) c
  from public.pronto_gl_entries e join public.pronto_gl_lines l on l.business_id=e.business_id and l.entry_id=e.id
  where e.business_id=p_business and e.entry_date between first_day and last_day and l.line_role='vat' and l.account_code in ('4.4.3.2.1','4.4.3.2.2','4.4.3.2.3') and e.source_kind in ('purchase','expense','expense_reversal')
  group by e.source_kind,l.account_code
 )
 select coalesce(sum(d-c) filter(where source_kind='purchase'),0),coalesce(sum(d-c) filter(where source_kind='expense'),0),coalesce(sum(c-d) filter(where source_kind='expense_reversal'),0),
 coalesce(jsonb_agg(jsonb_build_object('source_kind',source_kind,'account',account_code,'debit_cents',d::text,'credit_cents',c::text) order by source_kind,account_code),'[]'::jsonb)
 into purchases,expenses,reversals,deductions from v;
 select count(*) into input_count from public.pronto_gl_entries where business_id=p_business and entry_date between first_day and last_day and source_kind in ('purchase','expense','expense_reversal');
 select count(*) into missing_inputs from (
  select p.id from public.pronto_purchases p where p.business_id=p_business and (p.created_at at time zone 'Africa/Maputo')::date between first_day and last_day and not exists(select 1 from public.pronto_gl_entries e where e.business_id=p_business and e.source_kind='purchase' and e.source_record_id=p.id)
  union all select x.id from public.pronto_expenses x where x.business_id=p_business and (x.created_at at time zone 'Africa/Maputo')::date between first_day and last_day and not exists(select 1 from public.pronto_gl_entries e where e.business_id=p_business and e.source_kind='expense' and e.source_record_id=x.id)
  union all select x.id from public.pronto_expenses x where x.business_id=p_business and (x.reversed_at at time zone 'Africa/Maputo')::date between first_day and last_day and not exists(select 1 from public.pronto_gl_entries e where e.business_id=p_business and e.source_kind='expense_reversal' and e.source_record_id=x.id)
 ) x;
 select count(*) into missing_sales from public.pronto_sales s where s.business_id=p_business and (s.created_at at time zone 'Africa/Maputo')::date between first_day and last_day and not exists(select 1 from public.pronto_issued_fiscal_documents f where f.business_id=p_business and f.related_sale_id=s.id and f.document_type in ('FT','FR'));
 select count(*) into duplicates from (select supplier_nuit,lower(btrim(document_number)) as document_key from (select supplier_nuit,document_number from public.pronto_purchases where business_id=p_business and (created_at at time zone 'Africa/Maputo')::date<=last_day union all select supplier_nuit,document_number from public.pronto_expenses where business_id=p_business and (created_at at time zone 'Africa/Maputo')::date<=last_day) x where supplier_nuit is not null and nullif(btrim(document_number),'') is not null group by supplier_nuit,lower(btrim(document_number)) having count(*)>1) d;
 select coalesce(sum(l.credit_cents::numeric-l.debit_cents),0) into ledger_output from public.pronto_gl_entries e join public.pronto_gl_lines l on l.business_id=e.business_id and l.entry_id=e.id where e.business_id=p_business and e.entry_date between first_day and last_day and e.source_kind='fiscal' and l.line_role='vat' and l.account_code='4.4.3.3.1';
 select coalesce((select enabled from public.pronto_gl_posting_config where business_id=p_business),false) into active_config;
 result:=pronto_private.gl_vat_compute(sales,nd,nc,purchases,expenses,reversals);
 return result||jsonb_build_object('business_id',p_business,'kind','vat_assessment','from',first_day,'to',last_day,'currency','MZN','regime',settings.tax_regime,'preparation_only',true,'complete',true,'posting_enabled',active_config,'document_count',doc_count,'receipt_count',receipt_count,'input_count',input_count,'unposted_fiscal_count',missing_docs,'unposted_input_count',missing_inputs,'unissued_sale_count',missing_sales,'duplicate_supplier_reference_groups',duplicates,'ledger_output_vat',ledger_output::text,'ledger_reconciled',ledger_output=sales+nd-nc and missing_docs=0,'documents',docs,'rates',rates,'deductions',deductions,'prior_credit_applied',false,'external_adjustments_included',false,'import_deductions_included',false,'official_submission',false);
end $$;

-- Explicit evidence-based simulation; no credit is persisted or submitted.
create function public.pronto_gl_vat_preview_adjustment(p_business uuid,p_month date,p_prior_credit bigint,p_import_deduction bigint,p_increase bigint,p_decrease bigint,p_reference text) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare r jsonb; n numeric;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'gl_access_denied';end if;
 if p_prior_credit is null or p_import_deduction is null or p_increase is null or p_decrease is null or least(p_prior_credit,p_import_deduction,p_increase,p_decrease)<0 or greatest(p_prior_credit,p_import_deduction,p_increase,p_decrease)>999999999999999 then raise exception 'vat_adjustment_invalid';end if;
 if p_reference is null or length(btrim(p_reference))<5 or length(p_reference)>500 then raise exception 'vat_evidence_required';end if;
 r:=public.pronto_gl_vat_assessment(p_business,p_month);
 n:=(r->>'period_net')::numeric-p_prior_credit-p_import_deduction+p_increase-p_decrease;
 return r||jsonb_build_object('adjustment_preview',true,'prior_credit_cents',p_prior_credit::text,'import_deduction_cents',p_import_deduction::text,'increase_cents',p_increase::text,'decrease_cents',p_decrease::text,'adjustment_reference',btrim(p_reference),'adjusted_net',n::text,'adjusted_payable',greatest(n,0)::text,'adjusted_credit',greatest(-n,0)::text);
end $$;
revoke all on function public.pronto_gl_vat_preview_adjustment(uuid,date,bigint,bigint,bigint,bigint,text) from public,anon,authenticated,service_role;
grant execute on function public.pronto_gl_vat_preview_adjustment(uuid,date,bigint,bigint,bigint,bigint,text) to authenticated;
comment on function public.pronto_gl_vat_preview_adjustment(uuid,date,bigint,bigint,bigint,bigint,text) is 'Unverified documentary adjustments in a read-only simulation; never a submitted declaration, entitlement, carryforward posting or official tax balance.';
