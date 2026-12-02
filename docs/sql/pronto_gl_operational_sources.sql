-- Reviewed operational sources in the same immutable journal.
alter table public.pronto_gl_entries alter column source_document_id drop not null,
 add column source_kind text not null default 'fiscal' check(source_kind in ('fiscal','purchase','purchase_payment','expense','expense_reversal','inventory_cost','customer_refund')),
 add column source_record_id uuid,
 add column source_evidence jsonb not null default '{}'::jsonb,
 add constraint gl_source_kind_check check((source_kind='fiscal' and source_document_id is not null and source_record_id is null) or (source_kind<>'fiscal' and source_document_id is null and source_record_id is not null));
create unique index gl_operation_source_unique on public.pronto_gl_entries(business_id,source_kind,source_record_id) where source_record_id is not null;
alter table public.pronto_gl_lines drop constraint pronto_gl_lines_line_role_check;
alter table public.pronto_gl_lines add constraint pronto_gl_lines_line_role_check check(line_role in ('receivable','revenue','vat','settlement','inventory','expense','payable','cost'));
create function pronto_private.gl_payment_account(cfg public.pronto_gl_posting_config,p_method text) returns text language sql stable set search_path='' as $$
select case p_method when 'cash' then cfg.cash_code when 'transfer' then cfg.bank_code when 'mpesa' then cfg.mpesa_code when 'emola' then cfg.emola_code else null end
$$;
revoke all on function pronto_private.gl_payment_account(public.pronto_gl_posting_config,text) from public,anon,authenticated,service_role;
create function pronto_private.gl_post_operational(p_business uuid,p_kind text,p_source uuid,p_account text default null,p_cost bigint default null,p_evidence text default null) returns uuid language plpgsql security definer set search_path='' as $$
declare cfg public.pronto_gl_posting_config%rowtype; purchase public.pronto_purchases%rowtype; pay public.pronto_purchase_payments%rowtype; expense public.pronto_expenses%rowtype; f public.pronto_issued_fiscal_documents%rowtype; ret public.pronto_return_headers%rowtype;
 br uuid; dt date; gross bigint; deductible bigint; net bigint; settlement text; rows jsonb:='[]'; evidence jsonb; e uuid; original uuid; line jsonb; n int:=0; d bigint; c bigint; paid bigint;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'gl_access_denied';end if;
 if p_source is null or p_kind not in ('purchase','purchase_payment','expense','expense_reversal','inventory_cost','customer_refund') then raise exception 'gl_source_invalid';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_business::text||':gl-operations',0));
 select * into cfg from public.pronto_gl_posting_config where business_id=p_business and enabled;
 if not found then raise exception 'gl_config_not_enabled';end if;
 select id into e from public.pronto_gl_entries where business_id=p_business and source_kind=p_kind and source_record_id=p_source;
 if found then return e;end if;
 evidence:=jsonb_build_object('review_note',nullif(btrim(p_evidence),''));
 if p_kind='purchase' then
  select * into purchase from public.pronto_purchases where business_id=p_business and id=p_source for update;
  if not found then raise exception 'gl_source_not_found';end if;
  br:=purchase.branch_id;dt:=(purchase.created_at at time zone 'Africa/Maputo')::date;gross:=purchase.total_cents;deductible:=purchase.deductible_vat_cents;
  if purchase.supplier_id is null or coalesce(purchase.supplier_nuit,'')!~'^[0-9]{9}$' or nullif(btrim(purchase.document_number),'') is null or purchase.net_amount_cents is null or purchase.vat_amount_cents is null or deductible is null or deductible<0 or deductible>purchase.vat_amount_cents or purchase.net_amount_cents+purchase.vat_amount_cents<>gross then raise exception 'gl_supplier_fiscal_data_incomplete';end if;
  if p_account is null or p_account!~'^2\.[236](\.[0-9]+)*$' then raise exception 'gl_inventory_account_required';end if;
  if gross-deductible>0 then rows:=rows||pronto_private.gl_line(p_account,'inventory',gross-deductible,0);end if;
  if deductible>0 then rows:=rows||pronto_private.gl_line('4.4.3.2.1','vat',deductible,0);end if;
  if gross>0 then rows:=rows||pronto_private.gl_line('4.2.1','payable',0,gross);end if;
  evidence:=evidence||jsonb_build_object('supplier_document',purchase.document_number,'supplier_nuit',purchase.supplier_nuit,'deductible_vat_cents',deductible);
 elsif p_kind='purchase_payment' then
  select * into pay from public.pronto_purchase_payments where business_id=p_business and id=p_source;
  if not found then raise exception 'gl_source_not_found';end if;
  select * into purchase from public.pronto_purchases where business_id=p_business and id=pay.purchase_id;
  if not found then raise exception 'gl_source_not_found';end if;
  select id into original from public.pronto_gl_entries where business_id=p_business and source_kind='purchase' and source_record_id=purchase.id;
  if not found then raise exception 'gl_original_not_posted';end if;
  br:=purchase.branch_id;dt:=(pay.created_at at time zone 'Africa/Maputo')::date;gross:=pay.amount_cents;
  settlement:=pronto_private.gl_payment_account(cfg,pay.method);
  if settlement is null or gross<=0 then raise exception 'gl_payment_method_invalid';end if;
  rows:=pronto_private.gl_line('4.2.1','payable',gross,0)||pronto_private.gl_line(settlement,'settlement',0,gross);
  evidence:=evidence||jsonb_build_object('purchase_id',purchase.id,'payment_reference',pay.reference);
 elsif p_kind in ('expense','expense_reversal') then
  select * into expense from public.pronto_expenses where business_id=p_business and id=p_source for update;
  if not found then raise exception 'gl_source_not_found';end if;
  br:=expense.branch_id;
  if p_kind='expense_reversal' then
   if expense.reversed_at is null then raise exception 'gl_expense_not_reversed';end if;
   select id into original from public.pronto_gl_entries where business_id=p_business and source_kind='expense' and source_record_id=expense.id;
   if not found then raise exception 'gl_original_not_posted';end if;
   dt:=(expense.reversed_at at time zone 'Africa/Maputo')::date;
   select coalesce(jsonb_agg(jsonb_build_object('code',account_code,'role',line_role,'debit',credit_cents,'credit',debit_cents) order by line_no),'[]') into rows from public.pronto_gl_lines where business_id=p_business and entry_id=original;
   evidence:=evidence||jsonb_build_object('reversal_reason',expense.reversal_reason,'original_entry',original);
  else
   if expense.reversed_at is not null then raise exception 'gl_expense_already_reversed';end if;
   dt:=(expense.created_at at time zone 'Africa/Maputo')::date;gross:=expense.amount_cents;deductible:=expense.deductible_vat_cents;
   if expense.net_amount_cents is null or expense.vat_amount_cents is null or deductible is null or deductible<0 or deductible>expense.vat_amount_cents or expense.net_amount_cents+expense.vat_amount_cents<>gross or (deductible>0 and (coalesce(expense.supplier_nuit,'')!~'^[0-9]{9}$' or nullif(btrim(expense.document_number),'') is null)) then raise exception 'gl_supplier_fiscal_data_incomplete';end if;
   if p_account is null or p_account!~'^6\.[0-9]+(\.[0-9]+)*$' then raise exception 'gl_expense_account_required';end if;
   settlement:=pronto_private.gl_payment_account(cfg,expense.method);
   if settlement is null or gross<=0 then raise exception 'gl_payment_method_invalid';end if;
   if gross-deductible>0 then rows:=rows||pronto_private.gl_line(p_account,'expense',gross-deductible,0);end if;
   if deductible>0 then rows:=rows||pronto_private.gl_line('4.4.3.2.3','vat',deductible,0);end if;
   rows:=rows||pronto_private.gl_line(settlement,'settlement',0,gross);
   evidence:=evidence||jsonb_build_object('supplier_document',expense.document_number,'category',expense.category,'deductible_vat_cents',deductible);
  end if;
 elsif p_kind='inventory_cost' then
  select * into f from public.pronto_issued_fiscal_documents where business_id=p_business and id=p_source and document_type in ('FT','FR');
  if not found then raise exception 'gl_source_not_found';end if;
  if not exists(select 1 from public.pronto_gl_entries where business_id=p_business and source_document_id=f.id) then raise exception 'gl_original_not_posted';end if;
  if p_cost is null or p_cost<=0 or p_cost>999999999999 or coalesce(length(btrim(p_evidence)),0)<10 or p_account is null or p_account!~'^2\.2(\.[0-9]+)*$' then raise exception 'gl_verified_cost_required';end if;
  br:=f.branch_id;dt:=f.document_date;
  rows:=pronto_private.gl_line('6.1.1.2','cost',p_cost,0)||pronto_private.gl_line(p_account,'inventory',0,p_cost);
  evidence:=evidence||jsonb_build_object('fiscal_document',f.document_number,'verified_cost_cents',p_cost);
 else
  select * into ret from public.pronto_return_headers where business_id=p_business and id=p_source;
  if not found then raise exception 'gl_source_not_found';end if;
  -- Require an already posted credit note, linked to the same sale and explicitly identified by its UUID.
  if coalesce(p_evidence,'')!~'^[0-9a-fA-F-]{36}$' then raise exception 'gl_credit_note_required';end if;
  select * into f from public.pronto_issued_fiscal_documents where business_id=p_business and id=p_evidence::uuid and document_type='NC' and related_sale_id=ret.sale_id and total_cents=ret.amount_cents;
  if not found or not exists(select 1 from public.pronto_gl_entries where business_id=p_business and source_document_id=f.id) then raise exception 'gl_credit_note_required';end if;
  if exists(select 1 from public.pronto_gl_entries where business_id=p_business and source_kind='customer_refund' and source_evidence->>'credit_note_id'=f.id::text) then raise exception 'gl_credit_note_already_refunded';end if;
  settlement:=pronto_private.gl_payment_account(cfg,ret.method);gross:=ret.amount_cents;
  if settlement is null or gross<=0 then raise exception 'gl_payment_method_invalid';end if;
  br:=ret.branch_id;dt:=(ret.created_at at time zone 'Africa/Maputo')::date;
  rows:=pronto_private.gl_line('4.1.1','receivable',gross,0)||pronto_private.gl_line(settlement,'settlement',0,gross);
  evidence:=evidence||jsonb_build_object('credit_note_id',f.id,'return_id',ret.id);
 end if;
 if not coalesce(pronto_private.branch_allowed(p_business,br),false) then raise exception 'gl_access_denied';end if;
 select coalesce(sum((x->>'debit')::bigint),0),coalesce(sum((x->>'credit')::bigint),0) into d,c from jsonb_array_elements(rows) x;
 if d<>c then raise exception 'gl_unbalanced_entry';end if;
 insert into public.pronto_gl_entries(business_id,branch_id,source_kind,source_record_id,source_evidence,entry_date,description,debit_cents,credit_cents,line_count,posted_by) values(p_business,br,p_kind,p_source,evidence,dt,p_kind||' '||p_source::text,d,c,jsonb_array_length(rows),auth.uid()) returning id into e;
 for line in select value from jsonb_array_elements(rows) loop
  n:=n+1;insert into public.pronto_gl_lines(business_id,entry_id,line_no,account_code,line_role,debit_cents,credit_cents) values(p_business,e,n,line->>'code',line->>'role',(line->>'debit')::bigint,(line->>'credit')::bigint);
 end loop;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload) values(p_business,auth.uid(),'record.gl.post_operation',jsonb_build_object('entry_id',e,'kind',p_kind,'source_id',p_source,'debit_cents',d,'credit_cents',c));
 return e;
end $$;
revoke all on function pronto_private.gl_post_operational(uuid,text,uuid,text,bigint,text) from public,anon,authenticated,service_role;
grant execute on function pronto_private.gl_post_operational(uuid,text,uuid,text,bigint,text) to authenticated;
create function public.pronto_gl_post_operation(p_business uuid,p_kind text,p_source uuid,p_account text default null,p_cost bigint default null,p_evidence text default null) returns uuid language sql security invoker set search_path='' as $$select pronto_private.gl_post_operational(p_business,p_kind,p_source,p_account,p_cost,p_evidence)$$;
revoke all on function public.pronto_gl_post_operation(uuid,text,uuid,text,bigint,text) from public,anon,authenticated,service_role;
grant execute on function public.pronto_gl_post_operation(uuid,text,uuid,text,bigint,text) to authenticated;
comment on function pronto_private.gl_post_operational(uuid,text,uuid,text,bigint,text) is 'Owner-reviewed operation posting; no automatic estimate of inventory cost or retroactive posting. Fiscal source records are checked; each source posts once.';
