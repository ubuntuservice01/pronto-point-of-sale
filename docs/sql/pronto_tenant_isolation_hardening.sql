-- Phase 5.4. Tenant isolation defence in depth, no existing row changes.
-- Preserve existing single-column foreign keys and their deletion semantics.
alter table pronto_private.pending_product_photos enable row level security;
revoke all on pronto_private.pending_product_photos from public,anon,authenticated;
-- Branch helper: actual active membership (including kitchen/comanda), subscription and access schedule.
-- NULL means company-level scope; only owner or explicitly unrestricted member qualifies.
-- Owners may consult inactive branches for historical reports, never a branch from another business.
create or replace function pronto_private.branch_allowed(p_business uuid,p_branch uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((
  select case when p_branch is null then m.role='owner' or m.allowed_branch_ids is null
   else exists(select 1 from public.pronto_branches b where b.id=p_branch and b.business_id=p_business
    and (m.role='owner' or (b.active and (m.allowed_branch_ids is null or p_branch=any(m.allowed_branch_ids))))) end
  from public.pronto_memberships m
  where m.business_id=p_business and m.user_id=(select auth.uid()) and m.active
   and pronto_private.active_member_role(p_business)=m.role
 ),false)
$$;
-- Legacy fiscal records and import summaries had company role checks but no branch check.
create policy fiscal_documents_branch_scope on public.pronto_fiscal_documents as restrictive for select to authenticated
 using(pronto_private.branch_allowed(business_id,branch_id));
create policy product_imports_branch_scope on public.pronto_product_imports as restrictive for select to authenticated
 using(pronto_private.branch_allowed(business_id,branch_id));
-- Same-business constraints for formerly ID-only relationships.
create unique index if not exists tenant_scope_key_pronto_audit_events on public.pronto_audit_events(business_id,id);
create unique index if not exists tenant_scope_key_pronto_products on public.pronto_products(business_id,id);
create unique index if not exists tenant_scope_key_pronto_branches on public.pronto_branches(business_id,id);
create unique index if not exists tenant_scope_key_pronto_sales on public.pronto_sales(business_id,id);
create unique index if not exists tenant_scope_key_restaurant_tables on pronto_private.restaurant_tables(business_id,id);
create unique index if not exists tenant_scope_key_pronto_stock_transfers on public.pronto_stock_transfers(business_id,id);
create unique index if not exists tenant_scope_key_pronto_cash_sessions on public.pronto_cash_sessions(business_id,id);
create unique index if not exists tenant_scope_key_pronto_fiscal_documents on public.pronto_fiscal_documents(business_id,id);
create unique index if not exists tenant_scope_key_pronto_debt_payments on public.pronto_debt_payments(business_id,id);
create unique index if not exists tenant_scope_key_pronto_fiscal_series on public.pronto_fiscal_series(business_id,id);
create unique index if not exists tenant_scope_key_pronto_stock_movements on public.pronto_stock_movements(business_id,id);
create unique index if not exists tenant_scope_key_pronto_purchases on public.pronto_purchases(business_id,id);
create unique index if not exists tenant_scope_key_pronto_suppliers on public.pronto_suppliers(business_id,id);
create unique index if not exists tenant_scope_key_pronto_batches on public.pronto_batches(business_id,id);
create unique index if not exists tenant_scope_key_pronto_return_headers on public.pronto_return_headers(business_id,id);
alter table pronto_private.audit_chain_seals add constraint tenant_scope_fk_1 foreign key(business_id,event_id) references public.pronto_audit_events(business_id,id);
alter table pronto_private.pending_product_photos add constraint tenant_scope_fk_2 foreign key(business_id,product_id) references public.pronto_products(business_id,id) on delete cascade;
alter table pronto_private.pronto_product_imports add constraint tenant_scope_fk_3 foreign key(business_id,branch_id) references public.pronto_branches(business_id,id);
alter table pronto_private.restaurant_tabs add constraint tenant_scope_fk_4 foreign key(business_id,sale_id) references public.pronto_sales(business_id,id);
alter table pronto_private.restaurant_tabs add constraint tenant_scope_fk_5 foreign key(business_id,table_id) references pronto_private.restaurant_tables(business_id,id);
alter table pronto_private.restock_requests add constraint tenant_scope_fk_6 foreign key(business_id,transfer_id) references public.pronto_stock_transfers(business_id,id);
alter table pronto_private.shift_handovers add constraint tenant_scope_fk_7 foreign key(business_id,session_id) references public.pronto_cash_sessions(business_id,id);
alter table public.pronto_expense_schedules add constraint tenant_scope_fk_8 foreign key(business_id,branch_id) references public.pronto_branches(business_id,id);
alter table public.pronto_expenses add constraint tenant_scope_fk_9 foreign key(business_id,session_id) references public.pronto_cash_sessions(business_id,id);
alter table public.pronto_fiscal_documents add constraint tenant_scope_fk_10 foreign key(business_id,original_document_id) references public.pronto_fiscal_documents(business_id,id);
alter table public.pronto_issued_fiscal_documents add constraint tenant_scope_fk_11 foreign key(business_id,payment_id) references public.pronto_debt_payments(business_id,id) on delete restrict;
alter table public.pronto_issued_fiscal_documents add constraint tenant_scope_fk_12 foreign key(business_id,series_id) references public.pronto_fiscal_series(business_id,id) on delete restrict;
alter table public.pronto_pharmacy_dispensations add constraint tenant_scope_fk_13 foreign key(business_id,movement_id) references public.pronto_stock_movements(business_id,id);
alter table public.pronto_product_imports add constraint tenant_scope_fk_14 foreign key(business_id,branch_id) references public.pronto_branches(business_id,id);
alter table public.pronto_purchase_payments add constraint tenant_scope_fk_15 foreign key(business_id,purchase_id) references public.pronto_purchases(business_id,id);
alter table public.pronto_purchase_payments add constraint tenant_scope_fk_16 foreign key(business_id,session_id) references public.pronto_cash_sessions(business_id,id);
alter table public.pronto_purchases add constraint tenant_scope_fk_17 foreign key(business_id,supplier_id) references public.pronto_suppliers(business_id,id);
alter table public.pronto_return_headers add constraint tenant_scope_fk_18 foreign key(business_id,branch_id) references public.pronto_branches(business_id,id);
alter table public.pronto_return_headers add constraint tenant_scope_fk_19 foreign key(business_id,sale_id) references public.pronto_sales(business_id,id);
alter table public.pronto_return_headers add constraint tenant_scope_fk_20 foreign key(business_id,session_id) references public.pronto_cash_sessions(business_id,id);
alter table public.pronto_return_lines add constraint tenant_scope_fk_21 foreign key(business_id,batch_id) references public.pronto_batches(business_id,id);
alter table public.pronto_return_lines add constraint tenant_scope_fk_22 foreign key(business_id,product_id) references public.pronto_products(business_id,id);
alter table public.pronto_return_lines add constraint tenant_scope_fk_23 foreign key(business_id,return_id) references public.pronto_return_headers(business_id,id);
alter table public.pronto_stock_transfer_lines add constraint tenant_scope_fk_24 foreign key(business_id,source_batch_id) references public.pronto_batches(business_id,id);
alter table public.pronto_stock_transfer_lines add constraint tenant_scope_fk_25 foreign key(business_id,source_product_id) references public.pronto_products(business_id,id);
alter table public.pronto_stock_transfer_lines add constraint tenant_scope_fk_26 foreign key(business_id,target_product_id) references public.pronto_products(business_id,id);
alter table public.pronto_stock_transfer_lines add constraint tenant_scope_fk_27 foreign key(business_id,transfer_id) references public.pronto_stock_transfers(business_id,id);
alter table public.pronto_stock_transfers add constraint tenant_scope_fk_28 foreign key(business_id,source_branch_id) references public.pronto_branches(business_id,id);
alter table public.pronto_stock_transfers add constraint tenant_scope_fk_29 foreign key(business_id,target_branch_id) references public.pronto_branches(business_id,id);
-- Prevent reassignment of preferences to another tenant by a multi-business user.
create function pronto_private.guard_tenant_identity() returns trigger language plpgsql set search_path='' as $$
begin
 if old.business_id is distinct from new.business_id then raise exception 'tenant_identity_immutable' using errcode='42501';end if;
 return new;
end $$;
revoke all on function pronto_private.guard_tenant_identity() from public,anon,authenticated,service_role;
create trigger tenant_identity_immutable before update on public.pronto_business_module_preferences for each row execute function pronto_private.guard_tenant_identity();
create trigger tenant_identity_immutable before update on public.pronto_document_settings for each row execute function pronto_private.guard_tenant_identity();
create trigger tenant_identity_immutable before update on public.pronto_sale_catalog_preferences for each row execute function pronto_private.guard_tenant_identity();
create trigger tenant_identity_immutable before update on public.pronto_sale_receipt_preferences for each row execute function pronto_private.guard_tenant_identity();
create trigger tenant_identity_immutable before update on public.pronto_shop_navigation_preferences for each row execute function pronto_private.guard_tenant_identity();
comment on function pronto_private.branch_allowed(uuid,uuid) is 'Active membership, availability and schedule plus same-tenant branch scope. Owner may read historical inactive branches; unrestricted staff retains company-level scope.';
