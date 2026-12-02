-- Read-only baseline / recovery acceptance. Run on authorised isolated target.
-- Compare output with independently retained pre-backup baseline; counts alone are insufficient.
select current_setting('server_version') as postgres_version,
 (select count(*) from public.pronto_businesses) as companies,
 (select count(*) from public.pronto_sales) as sales,
 (select count(*) from public.pronto_issued_fiscal_documents) as fiscal_documents,
 (select count(*) from public.pronto_gl_entries) as accounting_entries,
 (select count(*) from public.pronto_audit_events) as audit_events,
 (select count(*) from pronto_private.audit_chain_seals) as audit_seals,
 (select count(*) from storage.objects) as storage_metadata,
 (select count(*) from pronto_private.fiscal_issue_release where enabled) as fiscal_releases;
with results as (
 select pronto_private.audit_chain_check_internal(id) r from public.pronto_businesses
)
select count(*) as companies_checked,count(*) filter(where r->>'valid'='true') as chains_valid,
 coalesce(sum((r->>'invalid_count')::bigint),0) as invalid_seals,
 coalesce(sum((r->>'unsealed_count')::bigint),0) as unsealed_events from results;
select count(*) as unbalanced_entries from public.pronto_gl_entries e
where e.debit_cents<>e.credit_cents or
 e.debit_cents::numeric<>(select coalesce(sum(l.debit_cents::numeric),0) from public.pronto_gl_lines l where l.business_id=e.business_id and l.entry_id=e.id) or
 e.credit_cents::numeric<>(select coalesce(sum(l.credit_cents::numeric),0) from public.pronto_gl_lines l where l.business_id=e.business_id and l.entry_id=e.id);
select count(*) as malformed_documents from public.pronto_issued_fiscal_documents
where net_cents::numeric+vat_cents<>total_cents or currency<>'MZN';
