-- Operational follow-up to pronto_tax_process.sql and pronto_admin_fiscal_compliance_center.sql.
-- Run transactionally. Does not enable the archive, grant any release or issue any document.
-- Sale, accounting and fiscal controls remain untouched.
set local lock_timeout='3s';

alter table pronto_private.tax_process_activation
 add column reported_version text,
 add column reported_revision text,
 add column report_recorded_at timestamptz,
 add constraint tax_report_complete check (
  (reported_version is null and reported_revision is null and report_recorded_at is null)
  or (reported_version is not null and reported_version ~ '^[0-9]{1,5}[.][0-9]{1,5}[.][0-9]{1,5}$'
   and reported_revision is not null and reported_revision ~ '^[a-f0-9]{40}$' and report_recorded_at is not null)
 );
comment on column pronto_private.tax_process_activation.reported_revision is
 'Source revision identified by the operator after a telephone call. Neither a certificate nor an authenticated administrative decision.';

-- Uploaded files stay private. Only the original uploader may fetch the bytes.
-- Other authorised reviewers can compare a separately obtained copy with its digest.
-- PDF checks are format checks, not a malware scanner or a signature verification.
create function pronto_private.tax_archive_check() returns trigger
language plpgsql security invoker set search_path='' as $check$
declare data text;
begin
 if new.kind='admin_review' then return new; end if;
 if new.actor_id is distinct from auth.uid() or auth.uid() is null then
  raise exception 'tax_process_forbidden' using errcode='42501';
 end if;
 if octet_length(new.document_bytes) not between 64 and 2097152
    or new.sha256 is distinct from encode(extensions.digest(new.document_bytes,'sha256'),'hex') then
  raise exception 'tax_process_invalid_pdf';
 end if;
 data:=encode(new.document_bytes,'escape');
 if left(data,8) !~ '^%PDF-(1[.][0-7]|2[.]0)$'
    or right(data,128) !~ 'startxref[[:space:]]+[0-9]+[[:space:]]+%%EOF[[:space:]]*$'
    or data ~* '/(JavaScript|JS|Launch|EmbeddedFile|OpenAction|RichMedia|Encrypt|XFA|AA)([^a-zA-Z0-9]|$)' then
  raise exception 'tax_process_invalid_pdf';
 end if;
 return new;
end
$check$;
revoke all on function pronto_private.tax_archive_check() from public,anon,authenticated,service_role;
create trigger tax_archive_check before insert on pronto_private.tax_process_events
for each row execute function pronto_private.tax_archive_check();

CREATE OR REPLACE FUNCTION pronto_private.tax_process_download(p_business uuid, p_admin boolean, p_revision bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r pronto_private.tax_process_events%rowtype;
begin
 perform pronto_private.tax_process_assert(p_business,p_admin,false);
 if not pronto_private.tax_process_archive_enabled() then raise exception 'tax_process_archive_disabled' using errcode='42501';end if;
 select * into r from pronto_private.tax_process_events where business_id=p_business and revision=p_revision and document_bytes is not null and actor_id=auth.uid();
 if not found then raise exception 'tax_process_unavailable' using errcode='42501';end if;
 return jsonb_build_object('business_id',r.business_id,'revision',r.revision,'kind',r.kind,'sha256',r.sha256,'base64',replace(encode(r.document_bytes,'base64'),chr(10),''));
end $function$;

CREATE OR REPLACE FUNCTION pronto_private.tax_process_read(p_business uuid, p_admin boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 perform pronto_private.tax_process_assert(p_business,p_admin,false);
 return pronto_private.tax_process_state(p_business)||jsonb_build_object(
 'business_id',p_business,'archive_enabled',pronto_private.tax_process_archive_enabled(),'preparation',jsonb_build_object(
   'nuit',exists(select 1 from public.pronto_document_settings d where d.business_id=p_business and d.nuit ~ '^[0-9]{9}$'),
   'configured',exists(select 1 from public.pronto_fiscal_settings f where f.business_id=p_business),
   'active_series',exists(select 1 from public.pronto_fiscal_series s where s.business_id=p_business and s.status='active'
    and s.fiscal_year=extract(year from now() at time zone 'Africa/Maputo'))
 ),'events',coalesce((
 select jsonb_agg(jsonb_build_object('revision',e.revision,'kind',e.kind,'reference',e.evidence_reference,
 'created_at',e.created_at,'sha256',e.sha256,'can_download',e.document_bytes is not null and e.actor_id=auth.uid(),'bytes',octet_length(e.document_bytes),'decision',e.decision,'reason',e.reason,'actor_id',e.actor_id)
 order by e.revision desc) from pronto_private.tax_process_events e where e.business_id=p_business
 ),'[]'::jsonb));
end $function$;

CREATE OR REPLACE FUNCTION pronto_private.admin_fiscal_compliance_snapshot(p_page integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare platform jsonb; businesses jsonb; history jsonb; totals jsonb;
begin
 if auth.uid() is null or not pronto_private.is_ubuntu_super_admin() then raise exception 'admin_required' using errcode='42501';end if;
 if p_page is null or p_page not between 0 and 100000 then raise exception 'compliance_invalid_page';end if;
 select jsonb_build_object('revision',revision,'stage',stage,'evidence_reference',evidence_reference,'version_reference',version_reference,'reason',reason,'recorded_at',recorded_at) into platform
 from pronto_private.fiscal_compliance_events where business_id is null order by revision desc limit 1;
 platform:=coalesce(platform,jsonb_build_object('revision',0,'stage','preparation','evidence_reference',null,'version_reference',null,'reason',null,'recorded_at',null));
 select jsonb_build_object(
 'businesses', (select count(*) from public.pronto_businesses),
 'active_businesses',(select count(*) from public.pronto_businesses where status='active' and archived_at is null and removed_at is null),
 'enabled_businesses',(select count(*) from pronto_private.fiscal_issue_release where enabled),
 'configured_businesses',(select count(*) from public.pronto_fiscal_settings),
 'series',(select count(*) from public.pronto_fiscal_series),
 'active_series',(select count(*) from public.pronto_fiscal_series where status='active'),
 'accounting_plans',(select count(*) from public.pronto_accounting_plans),
 'issued_documents',(select count(*) from public.pronto_issued_fiscal_documents),
 'gl_entries',(select count(*) from public.pronto_gl_entries)
 ) into totals;
 select coalesce(jsonb_agg(jsonb_build_object('business_id',b.id,'name',b.name,'status',b.status,'archived',b.archived_at is not null or b.removed_at is not null,
 'release_enabled',coalesce(r.enabled,false),'authorization_reference',case when r.enabled then r.authorization_reference else null end,
 'fiscal_configured',exists(select 1 from public.pronto_fiscal_settings f where f.business_id=b.id),
 'accounting_plan',exists(select 1 from public.pronto_accounting_plans a where a.business_id=b.id),
 'active_series',(select count(*) from public.pronto_fiscal_series s where s.business_id=b.id and s.status='active'),
 'revision',coalesce(e.revision,0),'stage',coalesce(e.stage,'pending'),'evidence_reference',e.evidence_reference,'version_reference',e.version_reference,'reason',e.reason,'recorded_at',e.recorded_at) order by lower(b.name),b.id),'[]'::jsonb) into businesses
 from (select * from public.pronto_businesses order by lower(name),id limit 50 offset (p_page::bigint*50)) b
 left join pronto_private.fiscal_issue_release r on r.business_id=b.id
 left join lateral(select revision,stage,evidence_reference,version_reference,reason,recorded_at from pronto_private.fiscal_compliance_events where business_id=b.id order by revision desc limit 1) e on true;
 select coalesce(jsonb_agg(jsonb_build_object('revision',x.revision,'business_id',x.business_id,'business_name',b.name,'stage',x.stage,'evidence_reference',x.evidence_reference,'version_reference',x.version_reference,'reason',x.reason,'actor_id',x.actor_id,'recorded_at',x.recorded_at) order by x.revision desc),'[]'::jsonb) into history
 from(select * from pronto_private.fiscal_compliance_events order by revision desc limit 50)x left join public.pronto_businesses b on b.id=x.business_id;
 return jsonb_build_object('archive',(
  select jsonb_build_object('enabled',enabled,'reported_version',reported_version,'reported_revision',reported_revision,'report_recorded_at',report_recorded_at)
  from pronto_private.tax_process_activation where singleton
 ),'platform',platform,'totals',totals,'businesses',businesses,'history',history,'page',p_page,'page_size',50,'certification_verified',false,'preapproval_locked',exists(select 1 from pg_catalog.pg_trigger where tgrelid='pronto_private.fiscal_issue_release'::regclass and tgname='fiscal_preapproval_lock' and tgenabled in ('O','A')),'checked_at',statement_timestamp());
end $function$;

-- Preserve access to existing scoped calls only.
revoke all on function pronto_private.tax_process_download(uuid,boolean,bigint),pronto_private.tax_process_read(uuid,boolean),
 pronto_private.admin_fiscal_compliance_snapshot(integer) from public,anon,service_role;
grant execute on function pronto_private.tax_process_download(uuid,boolean,bigint),pronto_private.tax_process_read(uuid,boolean),
 pronto_private.admin_fiscal_compliance_snapshot(integer) to authenticated;
