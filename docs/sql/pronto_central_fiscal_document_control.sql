-- 7.4: administrative supervision of fiscal series and document models.
-- No actual issue or numbering; the preapproval gate from 7.1 remains in force.
lock table public.pronto_fiscal_series,public.pronto_issued_fiscal_documents in share row exclusive mode;
create function pronto_private.guard_central_fiscal_series() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.status='draft' and new.status='active' and not pronto_private.is_ubuntu_super_admin() then raise exception 'fiscal_series_admin_activation_required' using errcode='42501';end if;
 if new.last_number is distinct from old.last_number and (auth.uid() is null or not exists(select 1 from pronto_private.fiscal_issue_release where business_id=old.business_id and enabled)) then raise exception 'fiscal_series_release_required' using errcode='42501';end if;
 return new;
end $$;
revoke all on function pronto_private.guard_central_fiscal_series() from public,anon,authenticated,service_role;
create trigger central_fiscal_series_guard before update on public.pronto_fiscal_series for each row execute function pronto_private.guard_central_fiscal_series();
create trigger fiscal_series_no_truncate before truncate on public.pronto_fiscal_series for each statement execute function pronto_private.guard_gl_posted();

create function pronto_private.guard_fiscal_document_release() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from pronto_private.fiscal_issue_release where business_id=new.business_id and enabled) then raise exception 'fiscal_document_release_required' using errcode='42501';end if;
 return new;
end $$;
revoke all on function pronto_private.guard_fiscal_document_release() from public,anon,authenticated,service_role;
create trigger central_fiscal_document_release before insert on public.pronto_issued_fiscal_documents for each row execute function pronto_private.guard_fiscal_document_release();

-- Merchant retains draft creation and the ability to close its own series.
-- Activation is now a separate Super Admin action.
create or replace function pronto_private.manage_fiscal_series(p_data jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare b uuid; br uuid; sid uuid; a text; t text; c text; y integer;
begin
 b:=(p_data->>'business_id')::uuid;
 if auth.uid() is null or coalesce(pronto_private.member_role(b),'')<>'owner' then raise exception 'fiscal_series_access_denied';end if;
 a:=p_data->>'action';
 if a='create' then
  br:=nullif(p_data->>'branch_id','')::uuid;
  t:=p_data->>'document_type';c:=upper(btrim(p_data->>'series_code'));y:=(p_data->>'fiscal_year')::integer;
  if br is not null and not exists(select 1 from public.pronto_branches where business_id=b and id=br and active) then raise exception 'fiscal_series_branch_invalid';end if;
  if t is null or t not in ('FT','FR','RC','NC','ND') or c is null or c !~ '^[A-Z0-9][A-Z0-9_-]{0,19}$' or y is null or y not between extract(year from now() at time zone 'Africa/Maputo')::int and extract(year from now() at time zone 'Africa/Maputo')::int+1 then raise exception 'fiscal_series_invalid';end if;
  insert into public.pronto_fiscal_series(business_id,branch_id,document_type,series_code,fiscal_year,created_by) values(b,br,t,c,y,auth.uid()) returning id into sid;
 elsif a='activate' then
  raise exception 'fiscal_series_admin_activation_required' using errcode='42501';
 elsif a='close' then
  update public.pronto_fiscal_series fs set status='closed',closed_at=now() where fs.business_id=b and fs.id=(p_data->>'series_id')::uuid and fs.status in ('draft','active') returning fs.id into sid;
  if sid is null then raise exception 'fiscal_series_unavailable';end if;
 else raise exception 'fiscal_series_action_invalid';end if;
 return sid;
end $$;

create table pronto_private.fiscal_control_events(
 revision bigint generated always as identity primary key,
 series_id uuid references public.pronto_fiscal_series(id) on delete restrict,
 document_type text not null check(document_type in ('FT','FR','RC','NC','ND')),
 action text not null,
 previous_status text,
 resulting_status text,
 version_reference text,
 evidence_reference text not null check(length(btrim(evidence_reference)) between 3 and 500),
 reason text not null check(length(btrim(reason)) between 10 and 1000),
 actor_id uuid not null,
 recorded_at timestamptz not null default clock_timestamp(),
 check(
 (series_id is not null and version_reference is null and ((action='series_activate' and previous_status='draft' and resulting_status='active') or (action='series_close' and previous_status in ('draft','active') and resulting_status='closed')) and previous_status is not null and resulting_status is not null)
 or
 (series_id is null and action in ('model_review_requested','model_review_recorded','model_corrections_required') and previous_status is null and resulting_status is null and version_reference is not null and length(btrim(version_reference)) between 3 and 150)
 )
);
create index fiscal_control_model_review_idx on pronto_private.fiscal_control_events(document_type,revision desc) where series_id is null;
alter table pronto_private.fiscal_control_events enable row level security;
revoke all on pronto_private.fiscal_control_events from public,anon,authenticated,service_role;
revoke all on sequence pronto_private.fiscal_control_events_revision_seq from public,anon,authenticated,service_role;
create trigger fiscal_control_immutable before update or delete on pronto_private.fiscal_control_events for each row execute function pronto_private.guard_gl_posted();
create trigger fiscal_control_no_truncate before truncate on pronto_private.fiscal_control_events for each statement execute function pronto_private.guard_gl_posted();

-- Counts are mathematical, without expanding the sequence into rows.
create function pronto_private.fiscal_series_health(p_last bigint,p_docs bigint,p_distinct bigint,p_in_range bigint,p_outside bigint,p_metadata bigint) returns jsonb
language plpgsql immutable set search_path='' as $$
begin
 if p_last is null or p_docs is null or p_distinct is null or p_in_range is null or p_outside is null or p_metadata is null or least(p_last,p_docs,p_distinct,p_in_range,p_outside,p_metadata)<0 or p_distinct>p_docs or p_in_range>p_distinct or p_in_range>p_last or p_outside>p_docs or p_metadata>p_docs then raise exception 'fiscal_series_stats_invalid';end if;
 return jsonb_build_object('missing_numbers',p_last-p_in_range,'duplicate_numbers',p_docs-p_distinct,'outside_range',p_outside,'metadata_mismatch',p_metadata,'consistent',p_last=p_in_range and p_docs=p_distinct and p_outside=0 and p_metadata=0);
end $$;
revoke all on function pronto_private.fiscal_series_health(bigint,bigint,bigint,bigint,bigint,bigint) from public,anon,authenticated,service_role;

create function pronto_private.admin_fiscal_control_snapshot(p_page integer default 0,p_type text default null,p_status text default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare totals jsonb; rows jsonb; hist jsonb; models jsonb; filtered bigint; yr integer:=extract(year from now() at time zone 'Africa/Maputo')::int;
begin
 if auth.uid() is null or not pronto_private.is_ubuntu_super_admin() then raise exception 'admin_required' using errcode='42501';end if;
 if p_page is null or p_page not between 0 and 100000 or (p_type is not null and p_type not in ('FT','FR','RC','NC','ND')) or (p_status is not null and p_status not in ('draft','active','closed')) then raise exception 'fiscal_control_invalid_filter';end if;
 with stats as (
 select s.id,s.business_id,b.name as business_name,s.branch_id,br.name as branch_name,s.document_type,s.series_code,s.fiscal_year,s.status,s.last_number,s.created_at,s.closed_at,
 (b.status='active' and b.archived_at is null and b.removed_at is null and (s.branch_id is null or coalesce(br.active,false))) as scope_active,
 count(d.id) as docs,
 pronto_private.fiscal_series_health(s.last_number,count(d.id),count(distinct d.sequence_number),
 count(distinct d.sequence_number) filter(where d.sequence_number between 1 and s.last_number),
 count(d.id) filter(where d.sequence_number not between 1 and s.last_number),
 count(d.id) filter(where d.business_id is distinct from s.business_id or d.document_type is distinct from s.document_type or d.series_code is distinct from s.series_code or (s.branch_id is not null and d.branch_id is distinct from s.branch_id) or extract(year from d.document_date)::int<>s.fiscal_year or d.document_number is distinct from (d.document_type||' '||d.series_code||'/'||d.sequence_number::text) or (d.document_type in ('RC','NC','ND') and not exists(select 1 from public.pronto_issued_fiscal_documents o where o.id=d.original_document_id and o.business_id=d.business_id and o.document_type in ('FT','FR'))))) as health
 from public.pronto_fiscal_series s join public.pronto_businesses b on b.id=s.business_id
 left join public.pronto_branches br on br.id=s.branch_id and br.business_id=s.business_id
 left join public.pronto_issued_fiscal_documents d on d.series_id=s.id
 group by s.id,b.name,b.status,b.archived_at,b.removed_at,br.name,br.active
 ), selected as (
 select * from stats where (p_type is null or document_type=p_type) and (p_status is null or status=p_status)
 )
 select
 (select jsonb_build_object('series',count(*),'draft',count(*) filter(where status='draft'),'active',count(*) filter(where status='active'),'closed',count(*) filter(where status='closed'),'inconsistent',count(*) filter(where not (health->>'consistent')::boolean),'documents',(select count(*) from public.pronto_issued_fiscal_documents),'orphan_documents',(select count(*) from public.pronto_issued_fiscal_documents d where not exists(select 1 from public.pronto_fiscal_series s where s.id=d.series_id)),'enabled_businesses',(select count(*) from pronto_private.fiscal_issue_release where enabled)) from stats),
 (select count(*) from selected),
 (select coalesce(jsonb_agg(to_jsonb(x) order by lower(x.business_name),x.document_type,x.fiscal_year desc,x.series_code,x.id),'[]'::jsonb) from(select * from selected order by lower(business_name),document_type,fiscal_year desc,series_code,id limit 50 offset (p_page::bigint*50))x)
 into totals,filtered,rows;
 select jsonb_agg(jsonb_build_object('document_type',m.t,'revision',coalesce(e.revision,0),'action',e.action,'version_reference',e.version_reference,'evidence_reference',e.evidence_reference,'reason',e.reason,'recorded_at',e.recorded_at) order by m.pos) into models from (values(1,'FT'),(2,'FR'),(3,'RC'),(4,'NC'),(5,'ND'))m(pos,t)
 left join lateral(select * from pronto_private.fiscal_control_events e where e.series_id is null and e.document_type=m.t order by revision desc limit 1)e on true;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.revision desc),'[]'::jsonb) into hist from (select e.*,s.series_code,b.name as business_name from pronto_private.fiscal_control_events e left join public.pronto_fiscal_series s on s.id=e.series_id left join public.pronto_businesses b on b.id=s.business_id order by e.revision desc limit 100)x;
 return jsonb_build_object('totals',totals,'series',rows,'models',models,'history',hist,'filtered',filtered,'page',p_page,'page_size',50,'year',yr,'checked_at',statement_timestamp());
end $$;

create function pronto_private.admin_fiscal_series_action(p_series uuid,p_expected_status text,p_expected_number bigint,p_action text,p_evidence text,p_reason text) returns bigint
language plpgsql security definer set search_path='' as $$
declare s public.pronto_fiscal_series%rowtype; result_status text; rev bigint;
begin
 if auth.uid() is null or not pronto_private.is_ubuntu_super_admin() then raise exception 'admin_required' using errcode='42501';end if;
 if p_series is null or p_expected_status is null or p_expected_status not in ('draft','active') or p_expected_number is null or p_expected_number<0 or p_action is null or p_action not in ('activate','close') or p_evidence is null or length(btrim(p_evidence)) not between 3 and 500 or p_reason is null or length(btrim(p_reason)) not between 10 and 1000 then raise exception 'fiscal_control_invalid';end if;
 select * into s from public.pronto_fiscal_series where id=p_series for update;
 if not found or s.status is distinct from p_expected_status or s.last_number is distinct from p_expected_number then raise exception 'fiscal_control_series_conflict' using errcode='40001';end if;
 if p_action='activate' then
  if s.status<>'draft' or s.last_number<>0 or s.fiscal_year<>extract(year from now() at time zone 'Africa/Maputo')::int or not exists(select 1 from public.pronto_businesses b where b.id=s.business_id and b.status='active' and b.archived_at is null and b.removed_at is null) or (s.branch_id is not null and not exists(select 1 from public.pronto_branches br where br.id=s.branch_id and br.business_id=s.business_id and br.active)) or exists(select 1 from public.pronto_issued_fiscal_documents where series_id=s.id) then raise exception 'fiscal_control_series_unavailable';end if;
  result_status:='active';
  update public.pronto_fiscal_series set status=result_status where id=s.id;
 else
  result_status:='closed';
  update public.pronto_fiscal_series set status=result_status,closed_at=now() where id=s.id;
 end if;
 insert into pronto_private.fiscal_control_events(series_id,document_type,action,previous_status,resulting_status,evidence_reference,reason,actor_id) values(s.id,s.document_type,'series_'||p_action,s.status,result_status,btrim(p_evidence),btrim(p_reason),auth.uid()) returning revision into rev;
 return rev;
end $$;

create function pronto_private.admin_fiscal_model_review(p_type text,p_expected bigint,p_action text,p_version text,p_evidence text,p_reason text) returns bigint
language plpgsql security definer set search_path='' as $$
declare prev bigint; rev bigint;
begin
 if auth.uid() is null or not pronto_private.is_ubuntu_super_admin() then raise exception 'admin_required' using errcode='42501';end if;
 if p_type is null or p_type not in ('FT','FR','RC','NC','ND') or p_expected is null or p_expected<0 or p_action is null or p_action not in ('model_review_requested','model_review_recorded','model_corrections_required') or p_version is null or length(btrim(p_version)) not between 3 and 150 or p_evidence is null or length(btrim(p_evidence)) not between 3 and 500 or p_reason is null or length(btrim(p_reason)) not between 10 and 1000 then raise exception 'fiscal_control_invalid';end if;
 perform pg_advisory_xact_lock(915042606);
 select coalesce(max(revision),0) into prev from pronto_private.fiscal_control_events where series_id is null and document_type=p_type;
 if prev<>p_expected then raise exception 'fiscal_control_model_conflict' using errcode='40001';end if;
 insert into pronto_private.fiscal_control_events(document_type,action,version_reference,evidence_reference,reason,actor_id) values(p_type,p_action,btrim(p_version),btrim(p_evidence),btrim(p_reason),auth.uid()) returning revision into rev;
 return rev;
end $$;
revoke all on function pronto_private.admin_fiscal_control_snapshot(integer,text,text),pronto_private.admin_fiscal_series_action(uuid,text,bigint,text,text,text),pronto_private.admin_fiscal_model_review(text,bigint,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function pronto_private.admin_fiscal_control_snapshot(integer,text,text),pronto_private.admin_fiscal_series_action(uuid,text,bigint,text,text,text),pronto_private.admin_fiscal_model_review(text,bigint,text,text,text,text) to authenticated;
create function public.pronto_admin_fiscal_control_snapshot(p_page integer default 0,p_type text default null,p_status text default null) returns jsonb language sql stable security invoker set search_path='' as $$select pronto_private.admin_fiscal_control_snapshot(p_page,p_type,p_status)$$;
create function public.pronto_admin_fiscal_series_action(p_series uuid,p_expected_status text,p_expected_number bigint,p_action text,p_evidence text,p_reason text) returns bigint language sql security invoker set search_path='' as $$select pronto_private.admin_fiscal_series_action(p_series,p_expected_status,p_expected_number,p_action,p_evidence,p_reason)$$;
create function public.pronto_admin_fiscal_model_review(p_type text,p_expected bigint,p_action text,p_version text,p_evidence text,p_reason text) returns bigint language sql security invoker set search_path='' as $$select pronto_private.admin_fiscal_model_review(p_type,p_expected,p_action,p_version,p_evidence,p_reason)$$;
revoke all on function public.pronto_admin_fiscal_control_snapshot(integer,text,text),public.pronto_admin_fiscal_series_action(uuid,text,bigint,text,text,text),public.pronto_admin_fiscal_model_review(text,bigint,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.pronto_admin_fiscal_control_snapshot(integer,text,text),public.pronto_admin_fiscal_series_action(uuid,text,bigint,text,text,text),public.pronto_admin_fiscal_model_review(text,bigint,text,text,text,text) to authenticated;
