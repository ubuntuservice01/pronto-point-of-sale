-- HF03 / HF10: narrowly scoped, read-only fiscal inspection; disabled on installation.
-- No merchant membership, no impersonation, no changes to fiscal release or operational RPCs.
begin;
create table pronto_private.fiscal_inspection_activation(
 singleton boolean primary key default true check(singleton), enabled boolean not null default false
);
insert into pronto_private.fiscal_inspection_activation(singleton,enabled) values(true,false);
create table pronto_private.fiscal_inspection_grants(
 inspector_id uuid primary key references auth.users(id),
 business_id uuid not null references public.pronto_businesses(id),
 granted_by uuid not null references auth.users(id),
 reference text not null check(length(btrim(reference)) between 5 and 200),
 granted_at timestamptz not null default now(),
 expires_at timestamptz not null,
 revoked_at timestamptz,
 check(expires_at>granted_at and expires_at<=granted_at+interval '24 hours')
);
create index fiscal_inspection_grants_business on pronto_private.fiscal_inspection_grants(business_id);
create table pronto_private.fiscal_inspection_log(
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.pronto_businesses(id),
 actor_id uuid not null references auth.users(id),
 inspector_id uuid not null references auth.users(id),
 action text not null check(action in ('grant','revoke','open','read','export')),
 section text, period_from date, period_to date,
 created_at timestamptz not null default now()
);
create index fiscal_inspection_log_business on pronto_private.fiscal_inspection_log(business_id,created_at desc);
alter table pronto_private.fiscal_inspection_activation enable row level security;
alter table pronto_private.fiscal_inspection_grants enable row level security;
alter table pronto_private.fiscal_inspection_log enable row level security;
revoke all on pronto_private.fiscal_inspection_activation,pronto_private.fiscal_inspection_grants,pronto_private.fiscal_inspection_log from public,anon,authenticated,service_role;
-- No update/delete/truncate access log even from ordinary application administrators.
create trigger fiscal_inspection_log_immutable before update or delete on pronto_private.fiscal_inspection_log
for each row execute function pronto_private.guard_gl_posted();
create trigger fiscal_inspection_log_no_truncate before truncate on pronto_private.fiscal_inspection_log
for each statement execute function pronto_private.guard_gl_posted();

create function pronto_private.inspection_session() returns uuid
language plpgsql stable security invoker set search_path='' as $$
declare u uuid:=auth.uid(); sid text:=auth.jwt()->>'session_id';
begin
 if u is null or sid is null or sid !~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$'
 or coalesce(auth.jwt()->>'is_anonymous','false')<>'false' then
  raise exception 'inspection_forbidden' using errcode='42501';
 end if;
 if not exists(select 1 from auth.sessions s join auth.users a on a.id=s.user_id
 where s.id=sid::uuid and s.user_id=u and (s.not_after is null or s.not_after>now())
 and (a.banned_until is null or a.banned_until<=now()) and a.email_confirmed_at is not null and not a.is_anonymous) then
  raise exception 'inspection_forbidden' using errcode='42501';
 end if;
 return u;
end $$;
create function pronto_private.inspection_dedicated(p_user uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from auth.users u where u.id=p_user and u.email_confirmed_at is not null and not u.is_anonymous
 and (u.banned_until is null or u.banned_until<=now())
 and u.raw_app_meta_data->>'pronto_fiscal_inspector'='true'
 and coalesce(u.raw_app_meta_data->>'pronto_password_change_required','false')='false')
 and not exists(select 1 from public.pronto_memberships m where m.user_id=p_user and m.active)
 and not exists(select 1 from pronto_private.ubuntu_super_admins a where a.user_id=p_user and a.active)
$$;
create function pronto_private.inspection_enabled() returns boolean
language sql stable security invoker set search_path='' as $$
 select coalesce((select enabled from pronto_private.fiscal_inspection_activation where singleton),false)
$$;

-- Dedicated accounts cannot be assigned active merchant or Super Admin privileges.
create function pronto_private.inspection_no_commercial_role() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.active and exists(select 1 from auth.users u where u.id=new.user_id and u.raw_app_meta_data->>'pronto_fiscal_inspector'='true')
 then raise exception 'inspection_dedicated_account' using errcode='42501';end if;
 return new;
end $$;
revoke all on function pronto_private.inspection_no_commercial_role() from public,anon,authenticated,service_role;
create trigger inspection_no_merchant_membership before insert or update on public.pronto_memberships
for each row execute function pronto_private.inspection_no_commercial_role();
create trigger inspection_no_super_admin before insert or update on pronto_private.ubuntu_super_admins
for each row execute function pronto_private.inspection_no_commercial_role();

-- Owner can inspect the grants and successful access history for their own business only.
-- Account identity is provisioned and verified independently by an authorized Auth administrator.
create function pronto_private.inspection_admin(p_business uuid,p_action text,p_inspector uuid,p_reference text,p_hours integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=pronto_private.inspection_session(); g pronto_private.fiscal_inspection_grants%rowtype; changed integer; logs jsonb;
begin
 if p_business is null or coalesce(pronto_private.active_member_role(p_business),'')<>'owner'
 or not exists(select 1 from public.pronto_businesses b where b.id=p_business and b.archived_at is null and b.removed_at is null) then
  raise exception 'inspection_forbidden' using errcode='42501';end if;
 if p_action='grant' then
  if not pronto_private.inspection_enabled() or p_inspector is null or p_inspector=u or not pronto_private.inspection_dedicated(p_inspector)
  or p_reference is null or length(btrim(p_reference)) not between 5 and 200 or p_hours is null or p_hours not between 1 and 24 then
   raise exception 'inspection_grant_invalid' using errcode='42501';end if;
  insert into pronto_private.fiscal_inspection_grants(inspector_id,business_id,granted_by,reference,granted_at,expires_at,revoked_at)
   values(p_inspector,p_business,u,btrim(p_reference),now(),now()+make_interval(hours=>p_hours),null)
   on conflict(inspector_id) do update set granted_by=excluded.granted_by,reference=excluded.reference,
    granted_at=excluded.granted_at,expires_at=excluded.expires_at,revoked_at=null
   where fiscal_inspection_grants.business_id=excluded.business_id
    and (fiscal_inspection_grants.revoked_at is not null or fiscal_inspection_grants.expires_at<=now());
  get diagnostics changed=row_count;
  if changed<>1 then raise exception 'inspection_grant_conflict' using errcode='42501';end if;
  insert into pronto_private.fiscal_inspection_log(business_id,actor_id,inspector_id,action) values(p_business,u,p_inspector,'grant');
 elsif p_action='revoke' then
  update pronto_private.fiscal_inspection_grants set revoked_at=now()
   where business_id=p_business and inspector_id=p_inspector and revoked_at is null;
  get diagnostics changed=row_count;
  if changed<>1 then raise exception 'inspection_grant_invalid' using errcode='42501';end if;
  insert into pronto_private.fiscal_inspection_log(business_id,actor_id,inspector_id,action) values(p_business,u,p_inspector,'revoke');
 elsif p_action is distinct from 'list' then raise exception 'inspection_action_invalid';end if;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc,t.id),'[]'::jsonb) into logs from
 (select id,actor_id,inspector_id,action,section,period_from,period_to,created_at
 from pronto_private.fiscal_inspection_log where business_id=p_business order by created_at desc,id limit 100) t;
 return jsonb_build_object('business_id',p_business,'enabled',pronto_private.inspection_enabled(),
 'grants',coalesce((select jsonb_agg(to_jsonb(x) order by x.granted_at desc) from pronto_private.fiscal_inspection_grants x where x.business_id=p_business),'[]'::jsonb),
 'recent_log',logs,'log_limit',100);
end $$;

-- Inspector chooses no tenant: derive it from the single, dedicated, current grant.
-- Row lock serializes successful queries against revocation; all responses audited.
create function pronto_private.inspection_read(p_section text,p_from date,p_to date,p_export boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=pronto_private.inspection_session(); g pronto_private.fiscal_inspection_grants%rowtype;
 b uuid; data jsonb; rows jsonb; n bigint; d date; amounts jsonb;
begin
 if not pronto_private.inspection_enabled() or not pronto_private.inspection_dedicated(u) then raise exception 'inspection_forbidden' using errcode='42501';end if;
 select x.* into g from pronto_private.fiscal_inspection_grants x where x.inspector_id=u and x.revoked_at is null
 and x.expires_at>now() for share;
 if not found then raise exception 'inspection_forbidden' using errcode='42501';end if;
 b:=g.business_id;
 if not exists(select 1 from public.pronto_businesses x where x.id=b and x.status='active' and x.archived_at is null and x.removed_at is null)
 then raise exception 'inspection_forbidden' using errcode='42501';end if;
 if p_export is null or p_section is null or p_section not in ('open','documents','series','journal','ledger','trial_balance','vat','audit')
 then raise exception 'inspection_section_invalid';end if;
 if p_section='open' then
  if p_export or p_from is not null or p_to is not null then raise exception 'inspection_section_invalid';end if;
  data:=jsonb_build_object('name',(select name from public.pronto_businesses where id=b),'expires_at',g.expires_at,'reference',g.reference);
 else
  if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 then raise exception 'inspection_period_invalid';end if;
  if p_section='documents' then
   select count(*) into n from public.pronto_issued_fiscal_documents x where x.business_id=b and x.document_date between p_from and p_to;
   if n>2000 then raise exception 'inspection_reduce_period';end if;
   select coalesce(jsonb_agg(jsonb_build_object('number',x.document_number,'type',x.document_type,'date',x.document_date,'series',x.series_code,
    'sequence',x.sequence_number::text,'seller',x.seller_snapshot,'customer',x.customer_snapshot,'lines',x.lines_snapshot,
    'net_cents',x.net_cents::text,'vat_cents',x.vat_cents::text,'total_cents',x.total_cents::text,'currency',x.currency,
    'original_number',o.document_number,'reason',x.correction_reason,'payment',x.payment_snapshot,'issued_at',x.issued_at) order by x.document_date,x.series_id,x.sequence_number),'[]'::jsonb)
   into rows from public.pronto_issued_fiscal_documents x left join public.pronto_issued_fiscal_documents o on o.business_id=b and o.id=x.original_document_id
   where x.business_id=b and x.document_date between p_from and p_to;
   data:=jsonb_build_object('rows',rows);
  elsif p_section='series' then
   select count(*) into n from public.pronto_fiscal_series x where x.business_id=b and x.fiscal_year between extract(year from p_from) and extract(year from p_to);
   if n>2000 then raise exception 'inspection_reduce_period';end if;
   select coalesce(jsonb_agg(jsonb_build_object('type',x.document_type,'series',x.series_code,'year',x.fiscal_year,'last_number',x.last_number::text,'status',x.status,'branch',v.name) order by x.fiscal_year,x.document_type,x.series_code),'[]'::jsonb)
    into rows from public.pronto_fiscal_series x left join public.pronto_branches v on v.business_id=b and v.id=x.branch_id
    where x.business_id=b and x.fiscal_year between extract(year from p_from) and extract(year from p_to);
   data:=jsonb_build_object('rows',rows);
  elsif p_section in ('journal','ledger') then
   select count(*) into n from public.pronto_gl_entries e join public.pronto_gl_lines l on l.business_id=b and l.entry_id=e.id
    where e.business_id=b and e.entry_date between p_from and p_to;
   if n>10000 then raise exception 'inspection_reduce_period';end if;
   select coalesce(jsonb_agg(jsonb_build_object('entry',e.id,'date',e.entry_date,'description',e.description,'source',e.source_kind,
    'account',l.account_code,'line',l.line_no,'debit_cents',l.debit_cents::text,'credit_cents',l.credit_cents::text)
    order by case when p_section='ledger' then l.account_code else '' end,e.entry_date,e.id,l.line_no),'[]'::jsonb)
    into rows from public.pronto_gl_entries e join public.pronto_gl_lines l on l.business_id=b and l.entry_id=e.id
    where e.business_id=b and e.entry_date between p_from and p_to;
   data:=jsonb_build_object('rows',rows,'movement_listing_only',p_section='ledger');
  elsif p_section='trial_balance' then
   with movements as (
    select l.account_code,coalesce(sum(l.debit_cents::numeric) filter(where e.entry_date<p_from),0) od,
    coalesce(sum(l.credit_cents::numeric) filter(where e.entry_date<p_from),0) oc,
    coalesce(sum(l.debit_cents::numeric) filter(where e.entry_date>=p_from),0) md,
    coalesce(sum(l.credit_cents::numeric) filter(where e.entry_date>=p_from),0) mc
    from public.pronto_gl_entries e join public.pronto_gl_lines l on l.business_id=b and l.entry_id=e.id
    where e.business_id=b and e.entry_date<=p_to group by l.account_code
   )
   select coalesce(jsonb_agg(jsonb_build_object('code',a.code,'name',a.name,'opening_debit',coalesce(m.od,0),'opening_credit',coalesce(m.oc,0),'period_debit',coalesce(m.md,0),'period_credit',coalesce(m.mc,0))),'[]'::jsonb)
   into amounts from public.pronto_gl_accounts a left join movements m on m.account_code=a.code where a.business_id=b and (a.postable or m.account_code is not null);
   data:=pronto_private.gl_trial_compute(amounts,false)||jsonb_build_object('plan_configured',exists(select 1 from public.pronto_accounting_plans x where x.business_id=b),'entry_count',(select count(*) from public.pronto_gl_entries x where x.business_id=b and x.entry_date<=p_to));
  elsif p_section='vat' then
   -- Only closed, persisted assessments; separate output VAT summary is not an official declaration.
   select coalesce(jsonb_agg(jsonb_build_object('month',x.month,'payable_cents',x.payable_cents::text,'credit_cents',x.credit_cents::text,'snapshot',x.snapshot,'closed_at',x.closed_at) order by x.month),'[]'::jsonb)
    into rows from public.pronto_gl_vat_periods x where x.business_id=b and x.month between date_trunc('month',p_from::timestamp)::date and p_to;
   data:=jsonb_build_object('rows',rows,'closed_periods_only',true);
  elsif p_section='audit' then
   select count(*) into n from public.pronto_audit_events x where x.business_id=b and (x.created_at at time zone 'Africa/Maputo')::date between p_from and p_to;
   if n>2000 then raise exception 'inspection_reduce_period';end if;
   select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'event',x.event,'date',x.created_at,'actor',x.actor_id) order by x.created_at,x.id),'[]'::jsonb)
    into rows from public.pronto_audit_events x where x.business_id=b and (x.created_at at time zone 'Africa/Maputo')::date between p_from and p_to;
   data:=jsonb_build_object('rows',rows,'integrity',pronto_private.audit_chain_check_internal(b)-'last_hash','payload_excluded',true);
  end if;
 end if;
 insert into pronto_private.fiscal_inspection_log(business_id,actor_id,inspector_id,action,section,period_from,period_to)
 values(b,u,u,case when p_section='open' then 'open' when p_export then 'export' else 'read' end,p_section,p_from,p_to);
 -- Return the original serialized JSON as text so nested monetary values retain precision in export.
 return jsonb_build_object('business_id',b,'section',p_section,'from',p_from,'to',p_to,'expires_at',g.expires_at,'currency','MZN','read_only',true,'data_json',data::text);
end $$;

revoke all on function pronto_private.inspection_session(),pronto_private.inspection_dedicated(uuid),pronto_private.inspection_enabled(),
 pronto_private.inspection_admin(uuid,text,uuid,text,integer),pronto_private.inspection_read(text,date,date,boolean) from public,anon,authenticated,service_role;
grant execute on function pronto_private.inspection_admin(uuid,text,uuid,text,integer),pronto_private.inspection_read(text,date,date,boolean) to authenticated;
create function public.pronto_inspection_admin(p_business uuid,p_action text,p_inspector uuid default null,p_reference text default null,p_hours integer default null)
returns jsonb language sql security invoker set search_path='' as $$
 select pronto_private.inspection_admin(p_business,p_action,p_inspector,p_reference,p_hours)
$$;
create function public.pronto_inspection_read(p_section text,p_from date default null,p_to date default null,p_export boolean default false)
returns jsonb language sql security invoker set search_path='' as $$
 select pronto_private.inspection_read(p_section,p_from,p_to,p_export)
$$;
revoke all on function public.pronto_inspection_admin(uuid,text,uuid,text,integer),public.pronto_inspection_read(text,date,date,boolean) from public,anon,authenticated,service_role;
grant execute on function public.pronto_inspection_admin(uuid,text,uuid,text,integer),public.pronto_inspection_read(text,date,date,boolean) to authenticated;
do $check$
begin
 if pronto_private.inspection_enabled() or has_table_privilege('authenticated','pronto_private.fiscal_inspection_grants','INSERT')
 or has_table_privilege('authenticated','pronto_private.fiscal_inspection_log','UPDATE')
 or has_function_privilege('anon','public.pronto_inspection_read(text,date,date,boolean)','EXECUTE')
 or not has_function_privilege('authenticated','public.pronto_inspection_read(text,date,date,boolean)','EXECUTE')
 or (select prosecdef from pg_proc where oid='public.pronto_inspection_read(text,date,date,boolean)'::regprocedure)
 then raise exception 'inspection_installation_assertion';end if;
end $check$;
commit;
