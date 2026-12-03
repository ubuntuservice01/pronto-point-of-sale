-- 8.5: read-only electronic journal over existing append-only, sealed audit events.
-- No new accounting entries, fiscal numbers, issuance authorization or backfill.
begin;
create function pronto_private.owner_fiscal_journal(p_business uuid,p_before bigint default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare integrity jsonb; page_rows jsonb; missing_docs bigint; duplicate_docs bigint; mismatched_docs bigint; orphan_events bigint; doc_count bigint; next_cursor bigint; page_count bigint;
begin
 if auth.uid() is null or p_business is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'owner_required' using errcode='42501';end if;
 if p_before is not null and p_before<1 then raise exception 'journal_cursor_invalid';end if;
 integrity:=pronto_private.audit_chain_check_internal(p_business);
 if p_before is not null and p_before>(integrity->>'last_sequence')::bigint then raise exception 'journal_cursor_invalid';end if;
 -- Reconcile canonical issuance event with immutable fiscal document.
 with docs as (
 select d.id,count(e.id) as event_count,count(e.id) filter(where e.actor_id is distinct from d.issued_by or e.payload->>'document_number' is distinct from d.document_number or e.payload->>'document_type' is distinct from d.document_type or e.payload->>'series_id' is distinct from d.series_id::text or e.payload->>'sequence_number' is distinct from d.sequence_number::text or e.payload->>'total_cents' is distinct from d.total_cents::text or e.payload->>'branch_id' is distinct from d.branch_id::text or s.event_id is null) as bad
 from public.pronto_issued_fiscal_documents d
 left join public.pronto_audit_events e on e.business_id=d.business_id and e.event='record.issued_fiscal_documents.insert' and e.payload->>'entity_id'=d.id::text
 left join pronto_private.audit_chain_seals s on s.event_id=e.id and s.business_id=d.business_id
 where d.business_id=p_business group by d.id
 )
 select count(*),count(*) filter(where docs.event_count=0),count(*) filter(where docs.event_count>1),count(*) filter(where docs.bad>0) into doc_count,missing_docs,duplicate_docs,mismatched_docs from docs;
 select count(*) into orphan_events from public.pronto_audit_events e where e.business_id=p_business and e.event='record.issued_fiscal_documents.insert'
 and not exists(select 1 from public.pronto_issued_fiscal_documents d where d.business_id=p_business and d.id::text=e.payload->>'entity_id');
 -- Keep every sealed event in order (including non-fiscal supporting events); no false claim of continuous
 -- fiscal-only numbering. Never export arbitrary audit payloads or customer snapshots.
 with page as materialized (
 select s.sequence_no,s.event_id,s.previous_hash,s.event_hash,s.legacy,s.sealed_at,e.created_at,e.actor_id,e.event,
 case when e.event='record.issued_fiscal_documents.insert' then 'fiscal_document'
 when e.event ~ '^(record\.(fiscal_|gl_|accounting_plans)|fiscal\.|gl\.)' then 'fiscal_control'
 when e.event ~ '^(cash\.|record\.cash_)' then 'cash'
 when e.event ~ '^(pos\.(sale|credit_sale|return|hold)|record\.(sales|sale_items|return_headers|return_lines|payment_allocations|debts|debt_payments|debt_ledger)\.)' then 'sale_payment'
 when e.event ~ '^(finance\.|record\.(purchases|purchase_payments|expenses|stock_movements|products)\.)' then 'business_operation'
 else 'supporting' end as category,
 d.id document_id,d.branch_id,d.document_number,d.document_type,d.series_code,d.sequence_number as fiscal_sequence,d.net_cents,d.vat_cents,d.total_cents
 from pronto_private.audit_chain_seals s join public.pronto_audit_events e on e.id=s.event_id and e.business_id=s.business_id
 left join public.pronto_issued_fiscal_documents d on d.business_id=e.business_id and e.event='record.issued_fiscal_documents.insert' and d.id::text=e.payload->>'entity_id'
 where s.business_id=p_business and (p_before is null or s.sequence_no<p_before)
 order by s.sequence_no desc limit 51
 ), selected as (select * from page order by sequence_no desc limit 50)
 select coalesce((select jsonb_agg(to_jsonb(a) order by a.sequence_no desc) from selected a),'[]'::jsonb),
 (select count(*) from page),(select min(sequence_no) from selected)
 into page_rows,page_count,next_cursor;
 return jsonb_build_object('format','pronto-electronic-journal-v1','official_fiscal',false,'business_id',p_business,'before',p_before,'next_before',case when page_count>50 then next_cursor else null end,
 'checked_at',statement_timestamp(),'integrity',integrity,'documents',jsonb_build_object('count',doc_count,'missing',missing_docs,'duplicate',duplicate_docs,'mismatch',mismatched_docs,'orphan_events',orphan_events),'rows',page_rows);
end $$;
revoke all on function pronto_private.owner_fiscal_journal(uuid,bigint) from public,anon,authenticated,service_role;
grant execute on function pronto_private.owner_fiscal_journal(uuid,bigint) to authenticated;
create function public.pronto_owner_fiscal_journal(p_business uuid,p_before bigint default null) returns jsonb language sql stable security invoker set search_path='' as $$select pronto_private.owner_fiscal_journal(p_business,p_before)$$;
revoke all on function public.pronto_owner_fiscal_journal(uuid,bigint) from public,anon,authenticated,service_role;
grant execute on function public.pronto_owner_fiscal_journal(uuid,bigint) to authenticated;
commit;
