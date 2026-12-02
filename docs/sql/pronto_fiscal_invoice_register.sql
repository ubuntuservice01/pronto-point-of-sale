-- 4.1: immutable issued invoice register, read only, never a SAF-T file.
create function public.pronto_fiscal_invoice_register(p_business uuid,p_from date,p_to date,p_branch uuid default null,p_series uuid default null,p_type text default 'all') returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare branch_label text; series_label text; result jsonb;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'fiscal_register_access_denied';end if;
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or p_type is null or p_type not in ('all','FT','FR') then raise exception 'fiscal_register_filter_invalid';end if;
 if p_branch is not null then
  select name into branch_label from public.pronto_branches where business_id=p_business and id=p_branch;
  if not found or not coalesce(pronto_private.branch_allowed(p_business,p_branch),false) then raise exception 'fiscal_register_branch_invalid';end if;
 else branch_label:='Todas as filiais autorizadas';end if;
 if p_series is not null then
  select document_type||' '||series_code||' / '||fiscal_year::text into series_label from public.pronto_fiscal_series where business_id=p_business and id=p_series and document_type in ('FT','FR') and (p_type='all' or document_type=p_type);
  if not found then raise exception 'fiscal_register_series_invalid';end if;
 else series_label:='Todas as séries';end if;
 with selected as materialized (
  select d.id,d.branch_id,d.series_id,d.document_type,d.series_code,d.sequence_number,d.document_number,d.document_date,d.issued_at,d.issued_by,d.related_sale_id,d.seller_snapshot,d.customer_snapshot,d.net_cents,d.vat_cents,d.total_cents,d.currency
  from public.pronto_issued_fiscal_documents d
  where d.business_id=p_business and d.document_date between p_from and p_to
  and d.document_type in ('FT','FR') and (p_type='all' or d.document_type=p_type)
  and (p_branch is null or d.branch_id=p_branch) and (p_series is null or d.series_id=p_series)
  and coalesce(pronto_private.branch_allowed(p_business,d.branch_id),false)
 ), totals as (
  select count(*) n,coalesce(sum(net_cents::numeric),0) net,coalesce(sum(vat_cents::numeric),0) vat,coalesce(sum(total_cents::numeric),0) gross,
  count(*) filter(where net_cents<0 or vat_cents<0 or net_cents::numeric+vat_cents<>total_cents or currency<>'MZN' or document_number is null) invalid
  from selected
 ), preview as (
  select * from selected order by document_date,series_id,sequence_number,id limit 2000
 )
 select jsonb_build_object('business_id',p_business,'kind','invoice_register','from',p_from,'to',p_to,'branch_id',p_branch,'branch_name',branch_label,'series_id',p_series,'series_name',series_label,'type',p_type,'currency','MZN','row_count',n,'complete',n<=2000,'invalid_count',invalid,'net_cents',net::text,'vat_cents',vat::text,'total_cents',gross::text,'generated_at',statement_timestamp(),'preparation_only',true,'rows',coalesce((
 select jsonb_agg(jsonb_build_object('id',id,'type',document_type,'number',document_number,'date',document_date,'series_id',series_id,'series',series_code,'sequence',sequence_number::text,'issued_at',issued_at,'issued_by',issued_by,'sale_id',related_sale_id,'branch',seller_snapshot->>'branch','seller_name',seller_snapshot->>'name','seller_nuit',seller_snapshot->>'nuit','customer_name',customer_snapshot->>'name','customer_nuit',customer_snapshot->>'nuit','net_cents',net_cents::text,'vat_cents',vat_cents::text,'total_cents',total_cents::text,'currency',currency) order by document_date,series_id,sequence_number,id) from preview),'[]'::jsonb)) into result from totals;
 return result;
end $$;
revoke all on function public.pronto_fiscal_invoice_register(uuid,date,date,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.pronto_fiscal_invoice_register(uuid,date,date,uuid,uuid,text) to authenticated;
comment on function public.pronto_fiscal_invoice_register(uuid,date,date,uuid,uuid,text) is 'Owner-only invoice register of FT and FR. Exact integer cents. Excludes draft sales, receipts and correction notes. Capped preview must not be exported as complete.';
