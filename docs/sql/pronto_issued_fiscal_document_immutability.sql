-- Phase 1.2: immutable issued-document store. No public issuance endpoint.
create table public.pronto_issued_fiscal_documents (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.pronto_businesses(id) on delete restrict,
 branch_id uuid,
 series_id uuid not null references public.pronto_fiscal_series(id) on delete restrict,
 document_type text not null check(document_type in ('FT','FR','RC','NC','ND')),
 series_code text not null check(series_code ~ '^[A-Z0-9][A-Z0-9_-]{0,19}$'),
 sequence_number bigint not null check(sequence_number between 1 and 999999999999),
 document_number text generated always as (document_type || ' ' || series_code || '/' || sequence_number::text) stored,
 document_date date not null,
 issued_at timestamptz not null default now(),
 issued_by uuid not null references auth.users(id) on delete restrict,
 related_sale_id uuid,
 original_document_id uuid,
 correction_reason text,
 idempotency_key uuid not null,
 seller_snapshot jsonb not null check(jsonb_typeof(seller_snapshot)='object' and seller_snapshot<>'{}'::jsonb),
 customer_snapshot jsonb not null check(jsonb_typeof(customer_snapshot)='object'),
 lines_snapshot jsonb not null check(case when jsonb_typeof(lines_snapshot)='array' then jsonb_array_length(lines_snapshot)>0 else false end),
 net_cents bigint not null check(net_cents>=0),
 vat_cents bigint not null check(vat_cents>=0),
 total_cents bigint not null check(total_cents=net_cents+vat_cents),
 currency text not null default 'MZN' check(currency='MZN'),
 unique(business_id,id),
 unique(series_id,sequence_number),
 unique(business_id,document_type,document_number),
 unique(business_id,idempotency_key),
 foreign key(business_id,branch_id) references public.pronto_branches(business_id,id) on delete restrict,
 foreign key(business_id,related_sale_id) references public.pronto_sales(business_id,id) on delete restrict,
 foreign key(business_id,original_document_id) references public.pronto_issued_fiscal_documents(business_id,id) on delete restrict,
 check(original_document_id is distinct from id),
 check(document_type not in ('NC','ND') or (original_document_id is not null and length(btrim(coalesce(correction_reason,'')))>=5))
);
alter table public.pronto_issued_fiscal_documents enable row level security;
revoke all on public.pronto_issued_fiscal_documents from public,anon,authenticated,service_role;
grant select on public.pronto_issued_fiscal_documents to authenticated;
create policy issued_fiscal_read on public.pronto_issued_fiscal_documents for select to authenticated using (
 (select auth.uid()) is not null and pronto_private.member_role(business_id) in ('owner','manager','finance','cashier') and pronto_private.branch_allowed(business_id,branch_id)
);
create function pronto_private.guard_issued_fiscal_document() returns trigger language plpgsql security invoker set search_path='' as $$
declare s public.pronto_fiscal_series%rowtype;
begin
 if tg_op<>'INSERT' then raise exception 'issued_fiscal_document_immutable';end if;
 if auth.uid() is null or new.issued_by is distinct from auth.uid() or coalesce(pronto_private.member_role(new.business_id),'') not in ('owner','manager','finance','cashier') or not coalesce(pronto_private.branch_allowed(new.business_id,new.branch_id),false) then raise exception 'issued_fiscal_access_denied';end if;
 select * into s from public.pronto_fiscal_series where id=new.series_id for update;
 if not found or s.business_id<>new.business_id or s.document_type<>new.document_type or s.series_code<>new.series_code or s.status<>'active' or s.last_number<>new.sequence_number or (s.branch_id is not null and s.branch_id is distinct from new.branch_id) or s.fiscal_year<>extract(year from new.document_date)::int or new.document_date<>(now() at time zone 'Africa/Maputo')::date then raise exception 'issued_fiscal_series_mismatch';end if;
 if new.issued_at<>now() then raise exception 'issued_fiscal_timestamp_invalid';end if;
 if new.original_document_id is not null and not exists(select 1 from public.pronto_issued_fiscal_documents d where d.business_id=new.business_id and d.id=new.original_document_id and d.document_type in ('FT','FR')) then raise exception 'issued_fiscal_original_invalid';end if;
 return new;
end $$;
revoke all on function pronto_private.guard_issued_fiscal_document() from public,anon,authenticated,service_role;
create trigger issued_fiscal_document_guard before insert or update or delete on public.pronto_issued_fiscal_documents for each row execute function pronto_private.guard_issued_fiscal_document();
create trigger issued_fiscal_no_truncate before truncate on public.pronto_issued_fiscal_documents for each statement execute function pronto_private.guard_issued_fiscal_document();
create function pronto_private.require_fiscal_number_document() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.pronto_issued_fiscal_documents d where d.series_id=new.id and d.business_id=new.business_id and d.sequence_number=new.last_number) then raise exception 'fiscal_number_without_document';end if;
 return null;
end $$;
revoke all on function pronto_private.require_fiscal_number_document() from public,anon,authenticated,service_role;
create constraint trigger fiscal_number_requires_document after update on public.pronto_fiscal_series deferrable initially deferred for each row when (old.last_number is distinct from new.last_number) execute function pronto_private.require_fiscal_number_document();
create function pronto_private.audit_issued_fiscal_document() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(new.business_id,new.issued_by,'record.issued_fiscal_documents.insert',jsonb_build_object('entity','pronto_issued_fiscal_documents','entity_id',new.id,'branch_id',new.branch_id,'document_number',new.document_number,'series_id',new.series_id,'sequence_number',new.sequence_number,'document_type',new.document_type,'total_cents',new.total_cents,'operation','insert','source','fiscal_immutable_v1'));
 return new;
end $$;
revoke all on function pronto_private.audit_issued_fiscal_document() from public,anon,authenticated,service_role;
create trigger issued_fiscal_document_audit after insert on public.pronto_issued_fiscal_documents for each row execute function pronto_private.audit_issued_fiscal_document();
-- Reference documents remain distinct from issued documents.
alter table public.pronto_fiscal_documents add constraint pronto_fiscal_reference_business_id_unique unique(business_id,id);
alter table public.pronto_fiscal_documents add constraint pronto_fiscal_reference_original_same_business foreign key(business_id,original_document_id) references public.pronto_fiscal_documents(business_id,id) on delete restrict;
create function pronto_private.guard_validated_fiscal_reference() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if old.status='validated' then raise exception 'validated_fiscal_reference_immutable';end if;
 if tg_op='DELETE' then return old;end if;
 return new;
end $$;
revoke all on function pronto_private.guard_validated_fiscal_reference() from public,anon,authenticated,service_role;
create trigger validated_fiscal_reference_guard before update or delete on public.pronto_fiscal_documents for each row execute function pronto_private.guard_validated_fiscal_reference();
comment on table public.pronto_issued_fiscal_documents is 'Immutable fiscal snapshot store. Invoice issuance and legal content validation are future phases; direct client writes forbidden.';
comment on trigger fiscal_number_requires_document on public.pronto_fiscal_series is 'Counter and issued snapshot must commit together; abandoned numbers roll back.';
