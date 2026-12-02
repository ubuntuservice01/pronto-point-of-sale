-- Monthly company-wide internal fiscal maps, no official submission.
create function public.pronto_fiscal_monthly_maps(p_business uuid,p_month date) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare d1 date;d2 date;sales jsonb;inputs jsonb;summary jsonb;vat jsonb;closed public.pronto_gl_vat_periods%rowtype;settings public.pronto_fiscal_settings%rowtype;sales_count bigint;input_count bigint;missing_sales bigint;pending_inputs bigint;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'fiscal_maps_access_denied';end if;
 if p_month is null or p_month<>date_trunc('month',p_month::timestamp)::date then raise exception 'fiscal_maps_month_invalid';end if;
 d1:=p_month;d2:=(d1+interval '1 month - 1 day')::date;
 with s as materialized (
 select f.id,f.document_type,f.document_number,f.document_date,f.seller_snapshot->>'branch' branch,f.customer_snapshot->>'name' customer,f.customer_snapshot->>'nuit' nuit,f.net_cents::numeric net,f.vat_cents::numeric tax,f.total_cents::numeric gross,case when f.document_type='NC' then -1 else 1 end sign,
 exists(select 1 from public.pronto_gl_entries e where e.business_id=p_business and e.source_document_id=f.id) posted
 from public.pronto_issued_fiscal_documents f where f.business_id=p_business and f.document_date between d1 and d2 and f.document_type in ('FT','FR','NC','ND')
 ), preview as (select * from s order by document_date,document_number,id limit 2000)
 select (select count(*) from s),
 (select jsonb_build_object('net',coalesce(sum(sign*net),0)::text,'vat',coalesce(sum(sign*tax),0)::text,'gross',coalesce(sum(sign*gross),0)::text,'unposted',count(*) filter(where not posted),'invalid',count(*) filter(where net<0 or tax<0 or net+tax<>gross)) from s),
 (select coalesce(jsonb_agg(jsonb_build_object('id',id,'type',document_type,'number',document_number,'date',document_date,'branch',branch,'customer',customer,'nuit',nuit,'net',(sign*net)::text,'vat',(sign*tax)::text,'gross',(sign*gross)::text,'posted',posted) order by document_date,document_number,id),'[]'::jsonb) from preview)
 into sales_count,summary,sales;
 with source as materialized (
 select 'purchase'::text kind,p.id,p.branch_id,(p.created_at at time zone 'Africa/Maputo')::date as movement_date,p.supplier label,p.supplier_nuit nuit,p.document_number doc,p.net_amount_cents::numeric net,p.vat_amount_cents::numeric tax,p.total_cents::numeric gross,p.deductible_vat_cents::numeric claimed,1 sign
 from public.pronto_purchases p where p.business_id=p_business and (p.created_at at time zone 'Africa/Maputo')::date between d1 and d2
 union all select 'expense',x.id,x.branch_id,(x.created_at at time zone 'Africa/Maputo')::date,x.label,x.supplier_nuit,x.document_number,x.net_amount_cents,x.vat_amount_cents,x.amount_cents,x.deductible_vat_cents,1
 from public.pronto_expenses x where x.business_id=p_business and (x.created_at at time zone 'Africa/Maputo')::date between d1 and d2
 union all select 'expense_reversal',x.id,x.branch_id,(x.reversed_at at time zone 'Africa/Maputo')::date,x.label,x.supplier_nuit,x.document_number,x.net_amount_cents,x.vat_amount_cents,x.amount_cents,x.deductible_vat_cents,-1
 from public.pronto_expenses x where x.business_id=p_business and (x.reversed_at at time zone 'Africa/Maputo')::date between d1 and d2
 ), ledger as (
 select e.source_kind,e.source_record_id,e.id,e.entry_date,coalesce(sum(l.debit_cents::numeric-l.credit_cents) filter(where l.line_role='vat' and l.account_code in ('4.4.3.2.1','4.4.3.2.2','4.4.3.2.3')),0) deduction
 from public.pronto_gl_entries e left join public.pronto_gl_lines l on l.business_id=e.business_id and l.entry_id=e.id
 where e.business_id=p_business and e.source_kind in ('purchase','expense','expense_reversal') group by e.source_kind,e.source_record_id,e.id,e.entry_date
 ), all_rows as materialized (
 select s.*,b.name branch,l.id entry_id,l.entry_date,coalesce(l.deduction,0) posted_vat,
 (s.net is not null and s.tax is not null and s.claimed is not null and s.net>=0 and s.tax>=0 and s.net+s.tax=s.gross and s.claimed between 0 and s.tax and (s.claimed=0 or (coalesce(s.nuit,'')~'^[0-9]{9}$' and nullif(btrim(s.doc),'') is not null))) valid
 from source s left join ledger l on l.source_kind=s.kind and l.source_record_id=s.id left join public.pronto_branches b on b.business_id=p_business and b.id=s.branch_id
 ), preview as(select * from all_rows order by movement_date,kind,id limit 2000), agg as (
 select count(*) n,count(*) filter(where entry_id is null or entry_date<>movement_date or valid is not true or posted_vat is distinct from sign*claimed) pending,
 coalesce(sum(sign*gross) filter(where kind='purchase'),0) purchase_gross,coalesce(sum(sign*gross) filter(where kind<>'purchase'),0) expense_gross,
 coalesce(sum(posted_vat) filter(where entry_date between d1 and d2),0) posted_vat,
 coalesce(sum(sign*claimed),0) declared_vat,count(*) filter(where valid is not true) missing_metadata from all_rows
 )
 select n,pending,summary||jsonb_build_object('purchase_gross',purchase_gross::text,'expense_gross',expense_gross::text,'input_posted_vat',posted_vat::text,'input_declared_vat',declared_vat::text,'input_missing_metadata',missing_metadata),
 (select coalesce(jsonb_agg(jsonb_build_object('kind',kind,'id',id,'date',movement_date,'branch',branch,'label',label,'nuit',nuit,'number',doc,'net',(sign*net)::text,'vat',(sign*tax)::text,'gross',(sign*gross)::text,'declared_deductible',(sign*claimed)::text,'posted_deductible',posted_vat::text,'entry_id',entry_id,'entry_date',entry_date,'valid',coalesce(valid,false)) order by movement_date,kind,id),'[]'::jsonb) from preview)
 into input_count,pending_inputs,summary,inputs from agg;
 select count(*) into missing_sales from public.pronto_sales s where s.business_id=p_business and (s.created_at at time zone 'Africa/Maputo')::date between d1 and d2 and not exists(select 1 from public.pronto_issued_fiscal_documents f where f.business_id=p_business and f.related_sale_id=s.id and f.document_type in ('FT','FR'));
 select * into closed from public.pronto_gl_vat_periods where business_id=p_business and month=d1;
 if found then vat:=closed.snapshot||jsonb_build_object('closed',true,'prior_credit_cents',closed.prior_credit_cents::text,'closed_payable',closed.payable_cents::text,'closed_credit',closed.credit_cents::text,'closed_at',closed.closed_at,'closing_entry_id',closed.closing_entry_id);
 else
 select * into settings from public.pronto_fiscal_settings where business_id=p_business;
 if found and settings.tax_regime='vat_registered' and settings.effective_from<=d1 then vat:=public.pronto_gl_vat_assessment(p_business,d1)||jsonb_build_object('closed',false);end if;
 end if;
 return jsonb_build_object('business_id',p_business,'kind','monthly_fiscal_maps','from',d1,'to',d2,'currency','MZN','preparation_only',true,'generated_at',statement_timestamp(),'complete',sales_count<=2000 and input_count<=2000,'sales_count',sales_count,'input_count',input_count,'missing_sales',missing_sales,'pending_inputs',pending_inputs,'summary',summary,'sales',sales,'inputs',inputs,'vat',vat);
end $$;
revoke all on function public.pronto_fiscal_monthly_maps(uuid,date) from public,anon,authenticated,service_role;
grant execute on function public.pronto_fiscal_monthly_maps(uuid,date) to authenticated;
comment on function public.pronto_fiscal_monthly_maps(uuid,date) is 'Monthly company-wide maps. Input date is registration/reversal date, not supplier invoice date. Missing values not inferred. Signed NC/reversals, RC excluded, posted input VAT separated. Limit 2000 rows per map.';
