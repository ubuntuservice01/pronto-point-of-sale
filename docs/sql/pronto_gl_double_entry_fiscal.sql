-- 2.2: immutable double-entry journal for issued fiscal documents.
-- Explicit company-level mapping; no legacy sales backfill and no duplicate POS revenue.
create table public.pronto_gl_posting_config(
 business_id uuid primary key references public.pronto_accounting_plans(business_id) on delete restrict,
 revenue_code text not null, cash_code text not null, bank_code text not null, mpesa_code text not null, emola_code text not null,
 enabled boolean not null default false, updated_by uuid not null references auth.users(id) on delete restrict, updated_at timestamptz not null default now(),
 foreign key(business_id,revenue_code) references public.pronto_gl_accounts(business_id,code),
 foreign key(business_id,cash_code) references public.pronto_gl_accounts(business_id,code),
 foreign key(business_id,bank_code) references public.pronto_gl_accounts(business_id,code),
 foreign key(business_id,mpesa_code) references public.pronto_gl_accounts(business_id,code),
 foreign key(business_id,emola_code) references public.pronto_gl_accounts(business_id,code),
 check(revenue_code~'^(7\.1\.[12]|7\.2)(\.[0-9]+)*$'),
 check(cash_code~'^1\.1(\.[0-9]+)*$'),
 check(bank_code~'^1\.2\.1(\.[0-9]+)*$'),
 check(mpesa_code~'^1\.[0-9]+(\.[0-9]+)*$' and emola_code~'^1\.[0-9]+(\.[0-9]+)*$'),
 check(mpesa_code<>emola_code and mpesa_code<>cash_code and mpesa_code<>bank_code and emola_code<>cash_code and emola_code<>bank_code)
);
create table public.pronto_gl_entries(
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.pronto_accounting_plans(business_id) on delete restrict,
 branch_id uuid, source_document_id uuid not null, entry_date date not null, description text not null,
 debit_cents bigint not null check(debit_cents>=0),credit_cents bigint not null check(credit_cents=debit_cents),
 line_count int not null check(line_count between 0 and 1000 and (line_count=0)=(debit_cents=0)),
 posted_by uuid not null references auth.users(id) on delete restrict,posted_at timestamptz not null default now(),
 unique(business_id,id),unique(business_id,source_document_id),
 foreign key(business_id,source_document_id) references public.pronto_issued_fiscal_documents(business_id,id) on delete restrict,
 foreign key(business_id,branch_id) references public.pronto_branches(business_id,id) on delete restrict
);
create table public.pronto_gl_lines(
 business_id uuid not null,entry_id uuid not null,line_no int not null check(line_no>0),account_code text not null,
 line_role text not null check(line_role in ('receivable','revenue','vat','settlement')),
 debit_cents bigint not null default 0 check(debit_cents>=0),credit_cents bigint not null default 0 check(credit_cents>=0),
 primary key(business_id,entry_id,line_no),
 foreign key(business_id,entry_id) references public.pronto_gl_entries(business_id,id) on delete restrict,
 foreign key(business_id,account_code) references public.pronto_gl_accounts(business_id,code) on delete restrict,
 check((debit_cents>0 and credit_cents=0) or (credit_cents>0 and debit_cents=0))
);
create index gl_lines_account_idx on public.pronto_gl_lines(business_id,account_code,entry_id);
create index gl_entries_date_idx on public.pronto_gl_entries(business_id,entry_date,id);
alter table public.pronto_gl_posting_config enable row level security;
alter table public.pronto_gl_entries enable row level security;
alter table public.pronto_gl_lines enable row level security;
revoke all on public.pronto_gl_posting_config,public.pronto_gl_entries,public.pronto_gl_lines from public,anon,authenticated,service_role;
grant select on public.pronto_gl_posting_config,public.pronto_gl_entries,public.pronto_gl_lines to authenticated;
create policy gl_config_owner on public.pronto_gl_posting_config for select to authenticated using ((select auth.uid()) is not null and pronto_private.member_role(business_id)='owner');
create policy gl_entries_owner on public.pronto_gl_entries for select to authenticated using ((select auth.uid()) is not null and pronto_private.member_role(business_id)='owner');
create policy gl_lines_owner on public.pronto_gl_lines for select to authenticated using ((select auth.uid()) is not null and pronto_private.member_role(business_id)='owner');
create function pronto_private.guard_gl_posted() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'gl_posted_immutable';end $$;
revoke all on function pronto_private.guard_gl_posted() from public,anon,authenticated,service_role;
create trigger gl_entries_immutable before update or delete on public.pronto_gl_entries for each row execute function pronto_private.guard_gl_posted();
create trigger gl_lines_immutable before update or delete on public.pronto_gl_lines for each row execute function pronto_private.guard_gl_posted();
create trigger gl_entries_no_truncate before truncate on public.pronto_gl_entries for each statement execute function pronto_private.guard_gl_posted();
create trigger gl_lines_no_truncate before truncate on public.pronto_gl_lines for each statement execute function pronto_private.guard_gl_posted();
create function pronto_private.guard_gl_line_insert() returns trigger language plpgsql set search_path='' as $$
declare e public.pronto_gl_entries%rowtype;
begin
 select * into e from public.pronto_gl_entries where business_id=new.business_id and id=new.entry_id for update;
 if not found or new.line_no>e.line_count then raise exception 'gl_line_outside_entry';end if;
 if not exists(select 1 from public.pronto_gl_accounts where business_id=new.business_id and code=new.account_code and active and postable) then raise exception 'gl_account_not_postable';end if;
 return new;
end $$;
revoke all on function pronto_private.guard_gl_line_insert() from public,anon,authenticated,service_role;
create trigger gl_line_insert_guard before insert on public.pronto_gl_lines for each row execute function pronto_private.guard_gl_line_insert();
create function pronto_private.validate_gl_balance() returns trigger language plpgsql set search_path='' as $$
declare n int; d bigint; c bigint;
begin
 select count(*),coalesce(sum(debit_cents),0),coalesce(sum(credit_cents),0) into n,d,c from public.pronto_gl_lines where business_id=new.business_id and entry_id=new.id;
 if n<>new.line_count or d<>new.debit_cents or c<>new.credit_cents or d<>c then raise exception 'gl_unbalanced_entry';end if;
 return null;
end $$;
revoke all on function pronto_private.validate_gl_balance() from public,anon,authenticated,service_role;
create constraint trigger gl_entry_balance after insert on public.pronto_gl_entries deferrable initially deferred for each row execute function pronto_private.validate_gl_balance();
create function pronto_private.save_gl_config(p_business uuid,p_revenue text,p_cash text,p_bank text,p_mpesa text,p_emola text,p_enabled boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg public.pronto_gl_posting_config%rowtype; code text;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'gl_access_denied';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_business::text||':glconfig',0));
 foreach code in array array[p_revenue,p_cash,p_bank,p_mpesa,p_emola,'4.1.1','4.4.3.3.1'] loop
  if code is null or not exists(select 1 from public.pronto_gl_accounts a where a.business_id=p_business and a.code=code and a.active and a.postable) then raise exception 'gl_account_not_postable';end if;
 end loop;
 insert into public.pronto_gl_posting_config(business_id,revenue_code,cash_code,bank_code,mpesa_code,emola_code,enabled,updated_by)
 values(p_business,p_revenue,p_cash,p_bank,p_mpesa,p_emola,p_enabled,auth.uid())
 on conflict(business_id) do update set revenue_code=excluded.revenue_code,cash_code=excluded.cash_code,bank_code=excluded.bank_code,mpesa_code=excluded.mpesa_code,emola_code=excluded.emola_code,enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=now() returning * into cfg;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload) values(p_business,auth.uid(),'record.gl.config',jsonb_build_object('enabled',p_enabled,'revenue',p_revenue,'cash',p_cash,'bank',p_bank,'mpesa',p_mpesa,'emola',p_emola));
 return to_jsonb(cfg);
end $$;
revoke all on function pronto_private.save_gl_config(uuid,text,text,text,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function pronto_private.save_gl_config(uuid,text,text,text,text,text,boolean) to authenticated;
create function public.pronto_gl_config_save(p_business uuid,p_revenue text,p_cash text,p_bank text,p_mpesa text,p_emola text,p_enabled boolean) returns jsonb language sql security invoker set search_path='' as $$select pronto_private.save_gl_config(p_business,p_revenue,p_cash,p_bank,p_mpesa,p_emola,p_enabled)$$;
revoke all on function public.pronto_gl_config_save(uuid,text,text,text,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.pronto_gl_config_save(uuid,text,text,text,text,text,boolean) to authenticated;
create function pronto_private.gl_line(p_code text,p_role text,p_debit bigint,p_credit bigint) returns jsonb language sql immutable set search_path='' as $$select jsonb_build_array(jsonb_build_object('code',p_code,'role',p_role,'debit',p_debit,'credit',p_credit))$$;
revoke all on function pronto_private.gl_line(text,text,bigint,bigint) from public,anon,authenticated,service_role;
create function pronto_private.post_fiscal_gl(p_business uuid,p_document uuid) returns uuid language plpgsql security invoker set search_path='' as $$
declare f public.pronto_issued_fiscal_documents%rowtype; cfg public.pronto_gl_posting_config%rowtype; e uuid; orig uuid; revenue text; method text; account text; amount bigint; allocated bigint:=0; payment_row record; rows jsonb:='[]'; debit bigint; credit bigint; line jsonb; i int:=0;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'') not in ('owner','manager','finance','cashier') then raise exception 'gl_access_denied';end if;
 select * into f from public.pronto_issued_fiscal_documents where business_id=p_business and id=p_document for update;
 if not found or not coalesce(pronto_private.branch_allowed(p_business,f.branch_id),false) then raise exception 'gl_document_not_found';end if;
 select id into e from public.pronto_gl_entries where business_id=p_business and source_document_id=f.id;
 if found then return e;end if;
 select * into cfg from public.pronto_gl_posting_config where business_id=p_business and enabled;
 if not found then raise exception 'gl_config_not_enabled';end if;
 revenue:=cfg.revenue_code;
 if f.document_type in ('RC','NC','ND') then
  select id into orig from public.pronto_gl_entries where business_id=p_business and source_document_id=f.original_document_id;
  if not found then raise exception 'gl_original_not_posted';end if;
  if f.document_type in ('NC','ND') then
   select account_code into revenue from public.pronto_gl_lines where business_id=p_business and entry_id=orig and line_role='revenue' limit 1;
   if not found and f.net_cents>0 then raise exception 'gl_original_revenue_missing';end if;
  end if;
 end if;
 if f.document_type in ('FT','FR','ND') then
  if f.total_cents>0 then rows:=rows||pronto_private.gl_line('4.1.1','receivable',f.total_cents,0);end if;
  if f.net_cents>0 then rows:=rows||pronto_private.gl_line(revenue,'revenue',0,f.net_cents);end if;
  if f.vat_cents>0 then rows:=rows||pronto_private.gl_line('4.4.3.3.1','vat',0,f.vat_cents);end if;
 elsif f.document_type='NC' then
  if f.net_cents>0 then rows:=rows||pronto_private.gl_line(revenue,'revenue',f.net_cents,0);end if;
  if f.vat_cents>0 then rows:=rows||pronto_private.gl_line('4.4.3.3.1','vat',f.vat_cents,0);end if;
  if f.total_cents>0 then rows:=rows||pronto_private.gl_line('4.1.1','receivable',0,f.total_cents);end if;
 elsif f.document_type<>'RC' then raise exception 'gl_type_invalid';
 end if;
 if f.document_type in ('FR','RC') and f.total_cents>0 then
  method:=f.payment_snapshot->>'method';
  if method='mixed' and f.document_type='FR' then
   for payment_row in select a.method,sum(a.amount_cents)::bigint as amount from public.pronto_payment_allocations a where a.business_id=p_business and a.sale_id=f.related_sale_id group by a.method order by a.method loop
    account:=case payment_row.method when 'cash' then cfg.cash_code when 'transfer' then cfg.bank_code when 'mpesa' then cfg.mpesa_code when 'emola' then cfg.emola_code else null end;
    if account is null or payment_row.amount<=0 then raise exception 'gl_payment_method_invalid';end if;
    allocated:=allocated+payment_row.amount;
    rows:=rows||pronto_private.gl_line(account,'settlement',payment_row.amount,0);
   end loop;
   if allocated<>f.total_cents then raise exception 'gl_payment_allocations_mismatch';end if;
  else
   account:=case method when 'cash' then cfg.cash_code when 'transfer' then cfg.bank_code when 'mpesa' then cfg.mpesa_code when 'emola' then cfg.emola_code else null end;
   if account is null then raise exception 'gl_payment_method_invalid';end if;
   rows:=rows||pronto_private.gl_line(account,'settlement',f.total_cents,0);
  end if;
  rows:=rows||pronto_private.gl_line('4.1.1','receivable',0,f.total_cents);
 end if;
 select coalesce(sum((x->>'debit')::bigint),0),coalesce(sum((x->>'credit')::bigint),0) into debit,credit from jsonb_array_elements(rows) x;
 if debit<>credit then raise exception 'gl_unbalanced_entry';end if;
 insert into public.pronto_gl_entries(business_id,branch_id,source_document_id,entry_date,description,debit_cents,credit_cents,line_count,posted_by)
 values(p_business,f.branch_id,f.id,f.document_date,'Documento '||f.document_number,debit,credit,jsonb_array_length(rows),auth.uid()) returning id into e;
 for line in select value from jsonb_array_elements(rows) loop
  i:=i+1;
  insert into public.pronto_gl_lines(business_id,entry_id,line_no,account_code,line_role,debit_cents,credit_cents) values(p_business,e,i,line->>'code',line->>'role',(line->>'debit')::bigint,(line->>'credit')::bigint);
 end loop;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload) values(p_business,auth.uid(),'record.gl.post',jsonb_build_object('entry_id',e,'document_id',f.id,'debit_cents',debit,'credit_cents',credit));
 return e;
end $$;
revoke all on function pronto_private.post_fiscal_gl(uuid,uuid) from public,anon,authenticated,service_role;
create function pronto_private.auto_post_fiscal_gl() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if exists(select 1 from public.pronto_gl_posting_config where business_id=new.business_id and enabled) then perform pronto_private.post_fiscal_gl(new.business_id,new.id);end if;
 return new;
end $$;
revoke all on function pronto_private.auto_post_fiscal_gl() from public,anon,authenticated,service_role;
create trigger issued_fiscal_gl_post after insert on public.pronto_issued_fiscal_documents for each row execute function pronto_private.auto_post_fiscal_gl();
create function pronto_private.review_post_gl(p_business uuid,p_document uuid) returns uuid language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'gl_access_denied';end if;
 return pronto_private.post_fiscal_gl(p_business,p_document);
end $$;
revoke all on function pronto_private.review_post_gl(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function pronto_private.review_post_gl(uuid,uuid) to authenticated;
create function public.pronto_gl_post_document(p_business uuid,p_document uuid) returns uuid language sql security invoker set search_path='' as $$select pronto_private.review_post_gl(p_business,p_document)$$;
revoke all on function public.pronto_gl_post_document(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.pronto_gl_post_document(uuid,uuid) to authenticated;
comment on table public.pronto_gl_entries is 'Automatic fiscal sales journal only. Purchases, expenses, stock costs, opening balances and refunds require separate verified mappings. No posting of raw sales in addition to issued invoices.';
