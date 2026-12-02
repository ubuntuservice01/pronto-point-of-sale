-- Phase 1.3: owner interface and explicit server-only release gate.
create table pronto_private.fiscal_issue_release (
 business_id uuid primary key references public.pronto_businesses(id) on delete restrict,
 enabled boolean not null default false,
 authorization_reference text not null check(length(btrim(authorization_reference))>=5),
 approved_at timestamptz not null default now()
);
alter table pronto_private.fiscal_issue_release enable row level security;
revoke all on pronto_private.fiscal_issue_release from public,anon,authenticated,service_role;
create function pronto_private.fiscal_workbench(p_business uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare sales jsonb; payments jsonb; documents jsonb; enabled boolean;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'fiscal_access_denied';end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into sales from (
 select s.id,s.branch_id,s.created_at,s.total_cents,coalesce(nullif(s.customer_name_snapshot,''),'Consumidor final') as customer,
 case when s.method='credit' then 'FT' else 'FR' end as document_type
 from public.pronto_sales s where s.business_id=p_business and s.status='completed' and s.fiscal_snapshot is not null and pronto_private.branch_allowed(p_business,s.branch_id)
 and not exists(select 1 from public.pronto_return_headers r where r.business_id=p_business and r.sale_id=s.id)
 and not exists(select 1 from public.pronto_issued_fiscal_documents f where f.business_id=p_business and f.related_sale_id=s.id and f.document_type in ('FT','FR'))
 order by s.created_at desc limit 100) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into payments from (
 select p.id,s.branch_id,p.created_at,p.amount_cents as total_cents,f.document_number,f.customer_snapshot->>'name' as customer,'RC'::text as document_type
 from public.pronto_debt_payments p join public.pronto_debts d on d.id=p.debt_id and d.business_id=p.business_id
 join public.pronto_sales s on s.id=d.sale_id and s.business_id=d.business_id
 join public.pronto_issued_fiscal_documents f on f.business_id=s.business_id and f.related_sale_id=s.id and f.document_type='FT'
 where p.business_id=p_business and pronto_private.branch_allowed(p_business,s.branch_id) and not exists(select 1 from public.pronto_issued_fiscal_documents r where r.business_id=p_business and r.payment_id=p.id)
 order by p.created_at desc limit 100) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.issued_at desc),'[]'::jsonb) into documents from (
 select f.id,f.document_type,f.document_number,f.document_date,f.issued_at,f.total_cents,f.customer_snapshot->>'name' as customer
 from public.pronto_issued_fiscal_documents f where f.business_id=p_business and pronto_private.branch_allowed(p_business,f.branch_id) order by f.issued_at desc limit 100) x;
 select r.enabled into enabled from pronto_private.fiscal_issue_release r where r.business_id=p_business;
 return jsonb_build_object('sales',sales,'payments',payments,'documents',documents,'issuance_enabled',coalesce(enabled,false));
end $$;
revoke all on function pronto_private.fiscal_workbench(uuid) from public,anon,authenticated,service_role;
grant execute on function pronto_private.fiscal_workbench(uuid) to authenticated;
create function public.pronto_fiscal_workbench(p_business uuid) returns jsonb language sql security invoker set search_path='' as $$ select pronto_private.fiscal_workbench(p_business) $$;
revoke all on function public.pronto_fiscal_workbench(uuid) from public,anon,authenticated,service_role;
grant execute on function public.pronto_fiscal_workbench(uuid) to authenticated;
create function pronto_private.release_fiscal_document(p_business uuid,p_type text,p_sale uuid,p_payment uuid,p_series uuid,p_key uuid) returns uuid language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'fiscal_access_denied';end if;
 if not exists(select 1 from pronto_private.fiscal_issue_release where business_id=p_business and enabled) then raise exception 'fiscal_issuance_disabled';end if;
 return pronto_private.issue_fiscal_document(p_business,p_type,p_sale,p_payment,p_series,p_key);
end $$;
revoke all on function pronto_private.release_fiscal_document(uuid,text,uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function pronto_private.release_fiscal_document(uuid,text,uuid,uuid,uuid,uuid) to authenticated;
create function public.pronto_fiscal_document_issue(p_business uuid,p_type text,p_sale uuid,p_payment uuid,p_series uuid,p_key uuid) returns uuid language sql security invoker set search_path='' as $$ select pronto_private.release_fiscal_document(p_business,p_type,p_sale,p_payment,p_series,p_key) $$;
revoke all on function public.pronto_fiscal_document_issue(uuid,text,uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.pronto_fiscal_document_issue(uuid,text,uuid,uuid,uuid,uuid) to authenticated;
comment on table pronto_private.fiscal_issue_release is 'Release gate is closed for every company by default. Only a privileged database migration after fiscal approval can enable production issuance.';
