-- HF02/HF08: read-only reconciliation, preserving the original invoice register.
begin;
create function pronto_private.invoice_settlement_state(p_adjusted numeric,p_documented numeric,p_recorded numeric,p_reversal boolean,p_invalid boolean)
returns text language sql immutable strict security invoker set search_path='' as $$
 select case when p_invalid or p_reversal or p_adjusted<0 or p_documented<>p_recorded or p_documented>p_adjusted then 'review'
 when p_adjusted=0 then 'zero' when p_documented=0 then 'unpaid' when p_documented<p_adjusted then 'partial' else 'paid' end
$$;
revoke all on function pronto_private.invoice_settlement_state(numeric,numeric,numeric,boolean,boolean) from public,anon,authenticated,service_role;
grant execute on function pronto_private.invoice_settlement_state(numeric,numeric,numeric,boolean,boolean) to authenticated;
create function public.pronto_fiscal_invoice_settlement_register(p_business uuid,p_from date,p_to date,p_branch uuid default null,p_series uuid default null,p_type text default 'all',p_status text default 'all')
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare r jsonb; result jsonb; cutoff timestamptz;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'fiscal_register_access_denied' using errcode='42501';end if;
 if p_status is null or p_status not in ('all','unpaid','partial','paid','zero','review','full_credit') then raise exception 'fiscal_settlement_filter_invalid';end if;
 r:=public.pronto_fiscal_invoice_register(p_business,p_from,p_to,p_branch,p_series,p_type);
 if r->>'complete' is distinct from 'true' or r->>'invalid_count' is distinct from '0' then raise exception 'fiscal_register_reduce_period';end if;
 cutoff:=((p_to+1)::timestamp at time zone 'Africa/Maputo');
 with invoices as materialized (
  select x.value as row_data,d.* from jsonb_array_elements(r->'rows') x
  join public.pronto_issued_fiscal_documents d on d.business_id=p_business and d.id=(x.value->>'id')::uuid
  where d.document_type in ('FT','FR') and coalesce(pronto_private.branch_allowed(p_business,d.branch_id),false)
 ), evidence as (
  select i.*,n.credit,n.debit,n.receipts,n.receipt_count,
   (case when i.document_type='FR' then i.total_cents::numeric else 0::numeric end)+n.receipts as documented,
   (case when i.document_type='FR' then i.total_cents::numeric else 0::numeric end)+p.paid as recorded,
   i.total_cents::numeric+n.debit-n.credit as adjusted,
   (n.invalid or i.issued_at>=cutoff or i.related_sale_id is null or
    i.payment_snapshot->>'amount_cents' is distinct from (case when i.document_type='FR' then i.total_cents else 0 end)::text or
    not exists(select 1 from public.pronto_sales s where s.business_id=p_business and s.id=i.related_sale_id and s.total_cents=i.total_cents and s.created_at<cutoff and ((i.document_type='FT' and s.method='credit') or (i.document_type='FR' and s.method<>'credit'))) or
    (i.document_type='FR' and (n.receipt_count>0 or p.paid<>0))) as evidence_invalid,
   (exists(select 1 from public.pronto_return_headers h where h.business_id=p_business and h.sale_id=i.related_sale_id and h.created_at<cutoff)
    or exists(select 1 from public.pronto_refunds h where h.business_id=p_business and h.sale_id=i.related_sale_id and h.created_at<cutoff)
    or exists(select 1 from public.pronto_debt_ledger l join public.pronto_debts debt on debt.business_id=l.business_id and debt.id=l.debt_id where l.business_id=p_business and debt.sale_id=i.related_sale_id and l.kind='cancel' and l.created_at<cutoff)) as operational_reversal
  from invoices i
  cross join lateral (
   select coalesce(sum(d.total_cents::numeric) filter(where d.document_type='NC'),0) credit,
    coalesce(sum(d.total_cents::numeric) filter(where d.document_type='ND'),0) debit,
    coalesce(sum(d.total_cents::numeric) filter(where d.document_type='RC'),0) receipts,
    count(*) filter(where d.document_type='RC') receipt_count,
    coalesce(bool_or(d.document_date<i.document_date or d.currency<>'MZN' or d.net_cents::numeric+d.vat_cents<>d.total_cents
    or (d.document_type in ('NC','ND') and (length(btrim(coalesce(d.correction_reason,'')))<5 or d.payment_snapshot->>'original_document_number' is distinct from i.document_number))
    or (d.document_type='RC' and (i.document_type<>'FT' or d.vat_cents<>0 or d.payment_snapshot->>'settlement_only' is distinct from 'true'
      or d.payment_snapshot->>'amount_cents' is distinct from d.total_cents::text or d.payment_snapshot->>'original_document_number' is distinct from i.document_number
      or d.related_sale_id is distinct from i.related_sale_id or pay.id is null or debt.sale_id is distinct from i.related_sale_id
      or pay.amount_cents is distinct from d.total_cents or pay.created_at>=cutoff))),false) invalid
   from public.pronto_issued_fiscal_documents d
   left join public.pronto_debt_payments pay on pay.business_id=d.business_id and pay.id=d.payment_id
   left join public.pronto_debts debt on debt.business_id=pay.business_id and debt.id=pay.debt_id
   where d.business_id=p_business and d.original_document_id=i.id and d.document_type in ('NC','ND','RC')
    and d.document_date<=p_to and d.issued_at<cutoff
    and coalesce(pronto_private.branch_allowed(p_business,d.branch_id),false)
  ) n
  cross join lateral (
   select coalesce(sum(pay.amount_cents::numeric),0) paid from public.pronto_debts debt
   join public.pronto_debt_payments pay on pay.business_id=debt.business_id and pay.debt_id=debt.id
   where debt.business_id=p_business and debt.sale_id=i.related_sale_id and pay.created_at<cutoff
  ) p
 ), classified as (
  select e.*,pronto_private.invoice_settlement_state(adjusted,documented,recorded,operational_reversal,evidence_invalid) settlement_status,
   case when credit>0 and adjusted=0 then 'full_credit' when credit>0 or debit>0 then 'adjusted' else 'none' end rectification_status
  from evidence e
 ), selected as (
  select * from classified where p_status='all' or (p_status='full_credit' and rectification_status='full_credit') or settlement_status=p_status
 )
 select jsonb_build_object('row_count',count(*),'complete',true,'invalid_count',0,
  'net_cents',coalesce(sum(net_cents::numeric),0)::text,'vat_cents',coalesce(sum(vat_cents::numeric),0)::text,'total_cents',coalesce(sum(total_cents::numeric),0)::text,
  'settlement_version',1,'settlement_filter',p_status,'as_of',p_to,'legal_cancellation_confirmed',false,
  'rows',coalesce(jsonb_agg(row_data||jsonb_build_object(
   'settlement_status',settlement_status,'rectification_status',rectification_status,'credit_cents',credit::text,'debit_cents',debit::text,
   'adjusted_cents',adjusted::text,'documented_cents',documented::text,'recorded_cents',recorded::text,'receipt_count',receipt_count,
   'missing_receipt_cents',greatest(recorded-documented,0)::text,'balance_cents',greatest(adjusted-documented,0)::text,
   'excess_cents',greatest(documented-adjusted,0)::text,'operational_reversal',operational_reversal,'evidence_invalid',evidence_invalid
  ) order by document_date,series_id,sequence_number,id),'[]'::jsonb)) into result from selected;
 return r||result;
end $$;
revoke all on function public.pronto_fiscal_invoice_settlement_register(uuid,date,date,uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.pronto_fiscal_invoice_settlement_register(uuid,date,date,uuid,uuid,text,text) to authenticated;
comment on function public.pronto_fiscal_invoice_settlement_register(uuid,date,date,uuid,uuid,text,text) is 'Owner-only invoker reconciliation of FT/FR with fiscal notes and documented receipts versus recorded debt payments. No legal cancellation inferred. Refuses truncated source.';
-- Verify immutable arithmetic and grants before commit; no production documents inserted.
do $verify$
begin
 if pronto_private.invoice_settlement_state(11600,0,0,false,false)<>'unpaid'
 or pronto_private.invoice_settlement_state(11600,5800,5800,false,false)<>'partial'
 or pronto_private.invoice_settlement_state(11600,11600,11600,false,false)<>'paid'
 or pronto_private.invoice_settlement_state(0,0,0,false,false)<>'zero'
 or pronto_private.invoice_settlement_state(11600,5800,11600,false,false)<>'review'
 or pronto_private.invoice_settlement_state(11600,11600,11600,true,false)<>'review'
 or pronto_private.invoice_settlement_state(100,200,200,false,false)<>'review'
 or pronto_private.invoice_settlement_state(-100,0,0,false,false)<>'review'
 or pronto_private.invoice_settlement_state(11600,11600,11600,false,true)<>'review' then raise exception 'settlement_classification_test_failed';end if;
 if has_function_privilege('anon','public.pronto_fiscal_invoice_settlement_register(uuid,date,date,uuid,uuid,text,text)','EXECUTE')
 or not has_function_privilege('authenticated','public.pronto_fiscal_invoice_settlement_register(uuid,date,date,uuid,uuid,text,text)','EXECUTE')
 or (select prosecdef from pg_proc where oid='public.pronto_fiscal_invoice_settlement_register(uuid,date,date,uuid,uuid,text,text)'::regprocedure) then raise exception 'settlement_permission_test_failed';end if;
end $verify$;
commit;
