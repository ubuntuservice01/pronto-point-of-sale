-- Internal source extract for future official SAF-T mapping.
-- Deliberately not SAF-T XML, no fabricated namespace, certificate, tax codes or schema.
create function public.pronto_fiscal_interchange_source(p_business uuid,p_month date) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare d2 date; doc_count bigint; purchase_count bigint; expense_count bigint; entry_count bigint; line_count bigint; invalid_count bigint; source_data jsonb; identity_data jsonb; plan_data jsonb; maps jsonb;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'fiscal_source_access_denied';end if;
 if p_month is null or p_month<>date_trunc('month',p_month::timestamp)::date then raise exception 'fiscal_source_month_invalid';end if;
 d2:=(p_month+interval '1 month - 1 day')::date;
 select jsonb_build_object('business_id',b.id,'legal_name',b.name,'nuit',s.nuit,'trade_name',s.display_name,'address',coalesce(nullif(s.address,''),b.address),'country','MZ','currency','MZN')
 into identity_data from public.pronto_businesses b left join public.pronto_document_settings s on s.business_id=b.id where b.id=p_business;
 if identity_data is null then raise exception 'fiscal_source_identity_missing';end if;
 select to_jsonb(a)-'created_by' into plan_data from public.pronto_accounting_plans a where business_id=p_business;
 select count(*),count(*) filter(where d.document_number is null or d.currency<>'MZN' or d.net_cents<0 or d.vat_cents<0 or d.net_cents::numeric+d.vat_cents<>d.total_cents or jsonb_typeof(d.lines_snapshot)<>'array' or (d.document_type='RC' and (d.vat_cents<>0 or d.payment_id is null or d.original_document_id is null)) or (d.document_type in ('NC','ND') and d.original_document_id is null))
 into doc_count,invalid_count from public.pronto_issued_fiscal_documents d where d.business_id=p_business and d.document_date between p_month and d2;
 select count(*) into purchase_count from public.pronto_purchases where business_id=p_business and (created_at at time zone 'Africa/Maputo')::date between p_month and d2;
 select count(*) into expense_count from public.pronto_expenses where business_id=p_business and ((created_at at time zone 'Africa/Maputo')::date between p_month and d2 or (reversed_at at time zone 'Africa/Maputo')::date between p_month and d2);
 select count(*) into entry_count from public.pronto_gl_entries where business_id=p_business and entry_date between p_month and d2;
 select count(*) into line_count from public.pronto_gl_lines l join public.pronto_gl_entries e on e.business_id=l.business_id and e.id=l.entry_id where e.business_id=p_business and e.entry_date between p_month and d2;
 if greatest(doc_count,purchase_count,expense_count,entry_count)>2000 or line_count>10000 then raise exception 'fiscal_source_month_too_large';end if;
 maps:=public.pronto_fiscal_monthly_maps(p_business,p_month);
 source_data:=jsonb_build_object(
 'format','pronto-internal-fiscal-source','version',1,'official_saft',false,'schema_status','AT_XSD_NOT_VERIFIED','submission_allowed',false,
 'notice','Internal source data only. Not SAF-T Moz, not an AT declaration. No official mapping or certification is asserted.',
 'generated_at',statement_timestamp(),'from',p_month,'to',d2,'identity',identity_data,'accounting_plan',plan_data,
 'counts',jsonb_build_object('documents',doc_count,'purchases',purchase_count,'expenses',expense_count,'entries',entry_count,'entry_lines',line_count),
 'quality',jsonb_build_object('invalid_documents',invalid_count,'missing_sales',maps->'missing_sales','pending_inputs',maps->'pending_inputs','maps_complete',maps->'complete','nuit_present',coalesce((identity_data->>'nuit')~'^[0-9]{9}$',false),'official_schema_missing',true,'supplier_invoice_date_available',false,'self_billing_supported',false),
 'series',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'branch_id',s.branch_id,'document_type',s.document_type,'series_code',s.series_code,'fiscal_year',s.fiscal_year,'last_number',s.last_number,'status',s.status) order by s.fiscal_year,s.document_type,s.series_code,s.id) from public.pronto_fiscal_series s where s.business_id=p_business and (s.fiscal_year=extract(year from p_month) or exists(select 1 from public.pronto_issued_fiscal_documents d where d.business_id=p_business and d.series_id=s.id and d.document_date between p_month and d2))),'[]'::jsonb),
 'documents',coalesce((select jsonb_agg((to_jsonb(d)-'idempotency_key'-'business_id')||jsonb_build_object('original_number',o.document_number,'original_type',o.document_type) order by d.document_date,d.series_id,d.sequence_number,d.id) from public.pronto_issued_fiscal_documents d left join public.pronto_issued_fiscal_documents o on o.business_id=d.business_id and o.id=d.original_document_id where d.business_id=p_business and d.document_date between p_month and d2),'[]'::jsonb),
 'purchases',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'branch_id',p.branch_id,'supplier_id',p.supplier_id,'supplier',p.supplier,'supplier_nuit',p.supplier_nuit,'document_number',p.document_number,'registered_at',p.created_at,'items',p.items,'net_cents',p.net_amount_cents,'vat_cents',p.vat_amount_cents,'deductible_cents',p.deductible_vat_cents,'total_cents',p.total_cents) order by p.created_at,p.id) from public.pronto_purchases p where p.business_id=p_business and (p.created_at at time zone 'Africa/Maputo')::date between p_month and d2),'[]'::jsonb),
 'expenses',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'branch_id',x.branch_id,'description',x.label,'category',x.category,'supplier_nuit',x.supplier_nuit,'document_number',x.document_number,'registered_at',x.created_at,'reversed_at',x.reversed_at,'reversal_reason',x.reversal_reason,'net_cents',x.net_amount_cents,'vat_cents',x.vat_amount_cents,'deductible_cents',x.deductible_vat_cents,'total_cents',x.amount_cents) order by x.created_at,x.id) from public.pronto_expenses x where x.business_id=p_business and ((x.created_at at time zone 'Africa/Maputo')::date between p_month and d2 or (x.reversed_at at time zone 'Africa/Maputo')::date between p_month and d2)),'[]'::jsonb),
 'accounts',coalesce((select jsonb_agg(jsonb_build_object('code',a.code,'name',a.name,'parent',a.parent_code,'official',a.official,'postable',a.postable,'active',a.active) order by a.code) from public.pronto_gl_accounts a where a.business_id=p_business),'[]'::jsonb),
 'journal',coalesce((select jsonb_agg((to_jsonb(e)-'business_id')||jsonb_build_object('lines',coalesce((select jsonb_agg(to_jsonb(l)-'business_id'-'entry_id' order by l.line_no) from public.pronto_gl_lines l where l.business_id=e.business_id and l.entry_id=e.id),'[]'::jsonb)) order by e.entry_date,e.posted_at,e.id) from public.pronto_gl_entries e where e.business_id=p_business and e.entry_date between p_month and d2),'[]'::jsonb),
 'vat',maps->'vat','map_summary',maps->'summary');
 -- Serialized on server; browser downloads unchanged bytes, avoiding JS number precision loss.
 return jsonb_build_object('business_id',p_business,'kind','internal_fiscal_source','from',p_month,'to',d2,'official_saft',false,'submission_allowed',false,'counts',source_data->'counts','quality',source_data->'quality','payload_text',source_data::text);
end $$;
revoke all on function public.pronto_fiscal_interchange_source(uuid,date) from public,anon,authenticated,service_role;
grant execute on function public.pronto_fiscal_interchange_source(uuid,date) to authenticated;
comment on function public.pronto_fiscal_interchange_source(uuid,date) is 'Owner scoped internal fiscal interchange source, not an official SAF-T Moz file. No submission. Unmapped and unsupported fields explicitly flagged.';
