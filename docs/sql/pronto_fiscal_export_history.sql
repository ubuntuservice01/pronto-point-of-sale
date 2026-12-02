-- 4.6: append-only history of fiscal export preparation, not proof of delivery.
create table public.pronto_fiscal_export_history(
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.pronto_businesses(id),
 request_id uuid not null,
 actor_id uuid not null,
 report_kind text not null check(report_kind in ('invoice_register','correction_register','monthly_fiscal_maps','vat_assessment','trial_balance','journal','ledger','internal_fiscal_source','experimental_fiscal_xml')),
 period_from date not null,
 period_to date not null,
 filename text not null check(length(filename) between 1 and 200 and filename ~ '^[A-Za-z0-9._-]+$'),
 file_format text not null check(file_format in ('csv','xlsx','xml','json','pdf')),
 hash_scope text not null check(hash_scope in ('file_bytes','report_source')),
 sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),
 byte_length bigint check(byte_length between 1 and 104857600),
 recorded_at timestamptz not null default clock_timestamp(),
 unique(business_id,request_id),
 check(period_to>=period_from and period_to-period_from<=366),
 check((file_format='pdf' and hash_scope='report_source' and byte_length is null) or (file_format<>'pdf' and hash_scope='file_bytes' and byte_length is not null)),
 check(right(filename,length(file_format)+1)='.'||file_format)
);
create index pronto_fiscal_export_history_scope on public.pronto_fiscal_export_history(business_id,recorded_at desc,id desc);
alter table public.pronto_fiscal_export_history enable row level security;
revoke all on public.pronto_fiscal_export_history from public,anon,authenticated,service_role;
grant select on public.pronto_fiscal_export_history to authenticated;
create policy fiscal_export_history_owner on public.pronto_fiscal_export_history for select to authenticated using(auth.uid() is not null and pronto_private.member_role(business_id)='owner');
create trigger fiscal_export_history_immutable before update or delete on public.pronto_fiscal_export_history for each row execute function pronto_private.guard_gl_posted();
create trigger fiscal_export_history_no_truncate before truncate on public.pronto_fiscal_export_history for each statement execute function pronto_private.guard_gl_posted();
create function pronto_private.record_fiscal_export(p_business uuid,p_request uuid,p_kind text,p_from date,p_to date,p_filename text,p_format text,p_scope text,p_hash text,p_size bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.pronto_fiscal_export_history%rowtype;actor uuid:=auth.uid();
begin
 if actor is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'fiscal_export_access_denied';end if;
 if p_request is null or p_kind is null or p_from is null or p_to is null or p_filename is null or p_format is null or p_scope is null or p_hash is null then raise exception 'fiscal_export_metadata_required';end if;
 insert into public.pronto_fiscal_export_history(business_id,request_id,actor_id,report_kind,period_from,period_to,filename,file_format,hash_scope,sha256,byte_length)
 values(p_business,p_request,actor,p_kind,p_from,p_to,p_filename,p_format,p_scope,p_hash,p_size)
 on conflict(business_id,request_id) do nothing returning * into r;
 if not found then
  select * into r from public.pronto_fiscal_export_history where business_id=p_business and request_id=p_request;
  if r.actor_id is distinct from actor or r.report_kind is distinct from p_kind or r.period_from is distinct from p_from or r.period_to is distinct from p_to or r.filename is distinct from p_filename or r.file_format is distinct from p_format or r.hash_scope is distinct from p_scope or r.sha256 is distinct from p_hash or r.byte_length is distinct from p_size then raise exception 'fiscal_export_idempotency_conflict';end if;
 end if;
 return jsonb_build_object('id',r.id,'business_id',r.business_id,'request_id',r.request_id,'actor_id',r.actor_id,'sha256',r.sha256,'recorded_at',r.recorded_at,'hash_scope',r.hash_scope,'filename',r.filename);
end $$;
revoke all on function pronto_private.record_fiscal_export(uuid,uuid,text,date,date,text,text,text,text,bigint) from public,anon,authenticated,service_role;
grant execute on function pronto_private.record_fiscal_export(uuid,uuid,text,date,date,text,text,text,text,bigint) to authenticated;
create function public.pronto_fiscal_record_export(p_business uuid,p_request uuid,p_kind text,p_from date,p_to date,p_filename text,p_format text,p_scope text,p_hash text,p_size bigint) returns jsonb
language sql security invoker set search_path='' as $$
 select pronto_private.record_fiscal_export(p_business,p_request,p_kind,p_from,p_to,p_filename,p_format,p_scope,p_hash,p_size)
$$;
revoke all on function public.pronto_fiscal_record_export(uuid,uuid,text,date,date,text,text,text,text,bigint) from public,anon,authenticated,service_role;
grant execute on function public.pronto_fiscal_record_export(uuid,uuid,text,date,date,text,text,text,text,bigint) to authenticated;
comment on table public.pronto_fiscal_export_history is 'Append-only client-reported export preparation metadata. Server records actor/time, not actual download or file authenticity. PDF hashes report source. No tax submission.';
