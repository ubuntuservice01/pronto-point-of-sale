-- Phase 5.1: extend the existing transactional audit, preserve its history.
create or replace function pronto_private.audit_business_mutation() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 v_old jsonb:='{}'::jsonb; v_new jsonb:='{}'::jsonb; v_row jsonb;
 v_before jsonb; v_after jsonb; v_changed jsonb; v_business uuid; v_target text; v_branch text;
 v_fields text[]:=array['price_cents','unit','stock','min_stock','active','allow_fractional','status','role','amount_cents','total_cents','balance_cents','credit_limit_cents','credit_blocked','opening_cash_cents','counted_cash_cents','opening_required','blind_close','schedule_enabled','start_time','end_time','manual_mode','qty_delta','quantity','qty','due_on','next_due_on','repeat_months','expires_at','cancelled','reversed_at','close_type','emergency_difference_cents','net_cents','vat_cents','net_amount_cents','net_subtotal_cents','vat_amount_cents','deductible_vat_cents','subtotal_cents','discount_cents','unit_price_cents','line_total_cents','unit_cost_cents','original_cents','balance_after_cents','expected_cash_cents','expected_at_close_cents','debit_cents','credit_cents','prior_credit_cents','payable_cents','fiscal_rate_bps','fiscal_treatment','tax_regime','prices_include_vat','effective_from','default_rate_bps','rate_bps','treatment','enabled','document_type','document_number','series_code','sequence_number','last_number','fiscal_year','document_date','entry_date','month','regime','template_version','code','account_code','line_no','line_count','source_kind','line_role','postable','official','revenue_code','cash_code','bank_code','mpesa_code','emola_code','report_kind','file_format','hash_scope','byte_length','period_from','period_to','state','direction','location_type','resellable','state_purchase','paper_format','show_logo','archived_at','removed_at','closed_at','received_at','cancelled_at','blocked_at','submitted_at','reviewed_at','approved_at','expires_on','imported_count'];
begin
 if tg_op<>'INSERT' then v_old:=to_jsonb(old);end if;
 if tg_op<>'DELETE' then v_new:=to_jsonb(new);end if;
 if tg_op='UPDATE' and v_old=v_new then return new;end if;
 v_row:=case when tg_op='DELETE' then v_old else v_new end;
 select coalesce(jsonb_agg(k order by k),'[]'::jsonb) into v_changed
 from jsonb_object_keys(v_old||v_new) k
 where v_old->k is distinct from v_new->k and k not in ('updated_at','revision','request_hash','idempotency_key');
 if tg_op='UPDATE' and v_changed='[]'::jsonb then return new;end if;
 -- Only explicitly allowed scalar values; no arbitrary snapshots, notes, credentials or customer contact data.
 select coalesce(jsonb_object_agg(k,v_old->k) filter(where v_old ? k and jsonb_typeof(v_old->k) in ('number','boolean','string','null')),'{}'::jsonb),
        coalesce(jsonb_object_agg(k,v_new->k) filter(where v_new ? k and jsonb_typeof(v_new->k) in ('number','boolean','string','null')),'{}'::jsonb)
 into v_before,v_after from unnest(v_fields) k
 where v_old->k is distinct from v_new->k;
 v_business:=case when tg_table_name='pronto_businesses' then (v_row->>'id')::uuid else (v_row->>'business_id')::uuid end;
 if v_business is null then raise exception 'audit_business_missing';end if;
 if tg_op='UPDATE' and v_old->>'business_id' is distinct from v_new->>'business_id' then raise exception 'audit_cross_business_change';end if;
 v_target:=coalesce(v_row->>'id',case when v_row ? 'entry_id' then (v_row->>'entry_id')||':'||(v_row->>'line_no') end,v_row->>'user_id',v_row->>'sale_id',v_row->>'product_id',v_row->>'session_id',v_row->>'code',v_row->>'branch_id',v_row->>'business_id');
 v_branch:=v_row->>'branch_id';
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(v_business,auth.uid(),'record.'||replace(tg_table_name,'pronto_','')||'.'||lower(tg_op),
 jsonb_build_object('entity',tg_table_schema||'.'||tg_table_name,'entity_id',v_target,'branch_id',v_branch,'operation',lower(tg_op),'changed_fields',v_changed,'before',v_before,'after',v_after,'source','db_audit_v2'));
 if tg_op='DELETE' then return old;end if; return new;
end $$;
revoke all on function pronto_private.audit_business_mutation() from public,anon,authenticated,service_role;
create trigger pronto_record_audit after insert or update or delete on public.pronto_accounting_plans for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on public.pronto_batches for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on public.pronto_business_module_preferences for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on public.pronto_cash_difference_notes for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on public.pronto_debt_ledger for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on public.pronto_fiscal_documents for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on public.pronto_fiscal_export_history for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on public.pronto_fiscal_sale_identity for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on public.pronto_fiscal_settings for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on public.pronto_fiscal_category_rules for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on public.pronto_gl_accounts for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on public.pronto_gl_entries for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on public.pronto_gl_lines for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on public.pronto_gl_posting_config for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on public.pronto_gl_vat_periods for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on public.pronto_payment_allocations for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on public.pronto_purchase_payments for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on public.pronto_return_headers for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on public.pronto_return_lines for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on public.pronto_sale_items for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on public.pronto_stock_transfer_lines for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on public.pronto_product_imports for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on public.pronto_sale_receipt_preferences for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on pronto_private.fiscal_issue_release for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on pronto_private.restaurant_tables for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on pronto_private.restaurant_tabs for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on pronto_private.restock_requests for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on pronto_private.shift_count_settings for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on pronto_private.shift_handovers for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on pronto_private.stock_usage_incidents for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_record_audit after insert or update or delete on pronto_private.platform_payments for each row execute function pronto_private.audit_business_mutation();
-- Company creation is safe after the parent exists. Do not add delete trigger to parent with FK-dependent audit.
create trigger pronto_business_creation_audit after insert on public.pronto_businesses for each row execute function pronto_private.audit_business_mutation();
-- Add explicit fiscal issuance values through the same audited path (avoid duplicate events).
drop trigger issued_fiscal_document_audit on public.pronto_issued_fiscal_documents;
create trigger issued_fiscal_document_audit after insert on public.pronto_issued_fiscal_documents for each row execute function pronto_private.audit_business_mutation();
create trigger pronto_audit_events_immutable before update or delete on public.pronto_audit_events for each row execute function pronto_private.guard_gl_posted();
create trigger pronto_audit_events_no_truncate before truncate on public.pronto_audit_events for each statement execute function pronto_private.guard_gl_posted();
comment on function pronto_private.audit_business_mutation() is 'Transactional row audit v2; auth actor, target, changed field names, only allowlisted scalar before/after. Does not log failed or read-only operations, or reconstruct historical events.';
