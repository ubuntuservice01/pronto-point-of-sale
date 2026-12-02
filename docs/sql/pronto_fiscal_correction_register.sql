-- 4.2: register corrections and settlements independently of invoice turnover.
create function pronto_private.fiscal_correction_totals(p_rows jsonb) returns jsonb language sql immutable security invoker set search_path='' as $$
 with r as(select * from jsonb_to_recordset(p_rows) x(type text,net_cents numeric,vat_cents numeric,total_cents numeric)),
 t as(select count(*) n,count(*) filter(where type='NC') nc_count,count(*) filter(where type='ND') nd_count,count(*) filter(where type='RC') rc_count,
 coalesce(sum(net_cents) filter(where type='NC'),0) nc_net,coalesce(sum(vat_cents) filter(where type='NC'),0) nc_vat,coalesce(sum(total_cents) filter(where type='NC'),0) nc_total,
 coalesce(sum(net_cents) filter(where type='ND'),0) nd_net,coalesce(sum(vat_cents) filter(where type='ND'),0) nd_vat,coalesce(sum(total_cents) filter(where type='ND'),0) nd_total,
 coalesce(sum(total_cents) filter(where type='RC'),0) rc_total,
 count(*) filter(where type is null or type not in ('NC','ND','RC') or net_cents is null or vat_cents is null or total_cents is null or least(net_cents,vat_cents,total_cents)<0 or net_cents+vat_cents<>total_cents or (type='RC' and vat_cents<>0)) invalid from r)
 select jsonb_build_object('row_count',n,'invalid_amount_count',invalid,'nc_count',nc_count,'nd_count',nd_count,'rc_count',rc_count,'nc_net',nc_net::text,'nc_vat',nc_vat::text,'nc_total',nc_total::text,'nd_net',nd_net::text,'nd_vat',nd_vat::text,'nd_total',nd_total::text,'rc_total',rc_total::text,'adjustment_net',(nd_net-nc_net)::text,'adjustment_vat',(nd_vat-nc_vat)::text,'adjustment_total',(nd_total-nc_total)::text) from t
$$;
revoke all on function pronto_private.fiscal_correction_totals(jsonb) from public,anon,authenticated,service_role;
grant execute on function pronto_private.fiscal_correction_totals(jsonb) to authenticated;
create function public.pronto_fiscal_correction_register(p_business uuid,p_from date,p_to date,p_branch uuid default null,p_series uuid default null,p_type text default 'all') returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare branch_label text;series_label text; result jsonb; amounts jsonb; details jsonb;invalid bigint;n bigint;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'fiscal_register_access_denied';end if;
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or p_type is null or p_type not in ('all','NC','ND','RC') then raise exception 'fiscal_register_filter_invalid';end if;
 if p_branch is not null then
  select name into branch_label from public.pronto_branches where business_id=p_business and id=p_branch;
  if not found or not coalesce(pronto_private.branch_allowed(p_business,p_branch),false) then raise exception 'fiscal_register_branch_invalid';end if;
 else branch_label:='Todas as filiais autorizadas';end if;
 if p_series is not null then
  select document_type||' '||series_code||' / '||fiscal_year::text into series_label from public.pronto_fiscal_series where business_id=p_business and id=p_series and document_type in ('NC','ND','RC') and (p_type='all' or document_type=p_type) and (p_branch is null or branch_id is null or branch_id=p_branch);
  if not found then raise exception 'fiscal_register_series_invalid';end if;
 else series_label:='Todas as séries';end if;
 with selected as materialized (
 select d.*,o.document_number original_number,o.document_type original_type
 from public.pronto_issued_fiscal_documents d left join public.pronto_issued_fiscal_documents o on o.business_id=d.business_id and o.id=d.original_document_id
 where d.business_id=p_business and d.document_date between p_from and p_to and d.document_type in ('NC','ND','RC') and (p_type='all' or d.document_type=p_type)
 and (p_branch is null or d.branch_id=p_branch) and (p_series is null or d.series_id=p_series) and coalesce(pronto_private.branch_allowed(p_business,d.branch_id),false)
 ), preview as(select * from selected order by document_date,series_id,sequence_number,id limit 2000)
 select (select count(*) from selected),
 (select count(*) from selected where document_number is null or currency<>'MZN' or original_number is null or original_type not in ('FT','FR') or (document_type in ('NC','ND') and length(btrim(coalesce(correction_reason,'')))<5) or (document_type='RC' and (original_type<>'FT' or payment_id is null or payment_snapshot->>'settlement_only' is distinct from 'true' or payment_snapshot->>'amount_cents' is distinct from total_cents::text))),
 (select coalesce(jsonb_agg(jsonb_build_object('type',document_type,'net_cents',net_cents::text,'vat_cents',vat_cents::text,'total_cents',total_cents::text)),'[]'::jsonb) from selected),
 (select coalesce(jsonb_agg(jsonb_build_object('id',id,'type',document_type,'number',document_number,'date',document_date,'series_id',series_id,'series',series_code,'sequence',sequence_number::text,'issued_at',issued_at,'issued_by',issued_by,'sale_id',related_sale_id,'branch',seller_snapshot->>'branch','seller_name',seller_snapshot->>'name','seller_nuit',seller_snapshot->>'nuit','customer_name',customer_snapshot->>'name','customer_nuit',customer_snapshot->>'nuit','net_cents',net_cents::text,'vat_cents',vat_cents::text,'total_cents',total_cents::text,'currency',currency,'original_id',original_document_id,'original_number',original_number,'original_type',original_type,'reason',correction_reason,'payment_id',payment_id,'payment_method',payment_snapshot->>'method','payment_reference',payment_snapshot->>'reference','settlement_only',document_type='RC') order by document_date,series_id,sequence_number,id),'[]'::jsonb) from preview)
 into n,invalid,amounts,details;
 result:=pronto_private.fiscal_correction_totals(amounts);
 return result||jsonb_build_object('business_id',p_business,'kind','correction_register','from',p_from,'to',p_to,'branch_id',p_branch,'branch_name',branch_label,'series_id',p_series,'series_name',series_label,'type',p_type,'currency','MZN','complete',n<=2000,'invalid_count',invalid+(result->>'invalid_amount_count')::bigint,'generated_at',statement_timestamp(),'preparation_only',true,'rows',details);
end $$;
revoke all on function public.pronto_fiscal_correction_register(uuid,date,date,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.pronto_fiscal_correction_register(uuid,date,date,uuid,uuid,text) to authenticated;
comment on function public.pronto_fiscal_correction_register(uuid,date,date,uuid,uuid,text) is 'Owner-only read-only register; notes in absolute amounts, signed adjustments ND minus NC, receipts isolated as settlements. No SAF-T submission.';
