-- Owner's work queue: source IDs and values are server-derived, never supplied as arbitrary journals.
create function pronto_private.gl_workbench(p_business uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare pending jsonb; recent jsonb; cfg jsonb;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'gl_access_denied';end if;
 select to_jsonb(c) into cfg from public.pronto_gl_posting_config c where business_id=p_business;
 select coalesce(jsonb_agg(to_jsonb(z) order by z.created_at desc),'[]') into pending from (
 select x.* from (
 select p.id as source_id,'purchase'::text as kind,p.created_at,p.total_cents as amount_cents,coalesce(p.supplier,'Fornecedor') as label,p.branch_id
 from public.pronto_purchases p where p.business_id=p_business
 union all select p.id,'purchase_payment',p.created_at,p.amount_cents,'Pagamento a fornecedor',s.branch_id from public.pronto_purchase_payments p join public.pronto_purchases s on s.business_id=p.business_id and s.id=p.purchase_id where p.business_id=p_business
 union all select e.id,'expense',e.created_at,e.amount_cents,e.label,e.branch_id from public.pronto_expenses e where e.business_id=p_business and e.reversed_at is null
 union all select e.id,'expense_reversal',e.reversed_at,e.amount_cents,e.label,e.branch_id from public.pronto_expenses e where e.business_id=p_business and e.reversed_at is not null and exists(select 1 from public.pronto_gl_entries j where j.business_id=p_business and j.source_kind='expense' and j.source_record_id=e.id)
 union all select f.id,'fiscal',f.issued_at,f.total_cents,f.document_number,f.branch_id from public.pronto_issued_fiscal_documents f where f.business_id=p_business
 union all select f.id,'inventory_cost',f.issued_at,f.total_cents,f.document_number,f.branch_id from public.pronto_issued_fiscal_documents f where f.business_id=p_business and f.document_type in ('FT','FR') and exists(select 1 from public.pronto_gl_entries j where j.business_id=p_business and j.source_document_id=f.id)
 union all select r.id,'customer_refund',r.created_at,r.amount_cents,'Reembolso',r.branch_id from public.pronto_return_headers r where r.business_id=p_business
 ) x where pronto_private.branch_allowed(p_business,x.branch_id)
 and not exists(select 1 from public.pronto_gl_entries j where j.business_id=p_business and j.source_kind=x.kind and (j.source_record_id=x.source_id or j.source_document_id=x.source_id))
 order by x.created_at desc limit 100) z;
 select coalesce(jsonb_agg(to_jsonb(z) order by z.posted_at desc),'[]') into recent from (select id,source_kind,source_record_id,source_document_id,entry_date,description,debit_cents,credit_cents,line_count,posted_at from public.pronto_gl_entries where business_id=p_business and pronto_private.branch_allowed(p_business,branch_id) order by posted_at desc limit 50) z;
 return jsonb_build_object('config',cfg,'pending',pending,'recent',recent);
end $$;
revoke all on function pronto_private.gl_workbench(uuid) from public,anon,authenticated,service_role;
grant execute on function pronto_private.gl_workbench(uuid) to authenticated;
create function public.pronto_gl_workbench(p_business uuid) returns jsonb language sql security invoker set search_path='' as $$select pronto_private.gl_workbench(p_business)$$;
revoke all on function public.pronto_gl_workbench(uuid) from public,anon,authenticated,service_role;
grant execute on function public.pronto_gl_workbench(uuid) to authenticated;
