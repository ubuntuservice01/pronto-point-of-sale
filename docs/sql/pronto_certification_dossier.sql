-- 7.10: dossier index and AT requirement tracking, never certification or release.
begin;
create function pronto_private.certification_catalog() returns table(key text,title text,reference_hint text,position integer)
language sql immutable security invoker set search_path='' as $$
 values ('memory','Memória descritiva','MD-PPOS-001 / documentação',1),
 ('technical_manual','Manual técnico e funcional','docs/fiscal/MANUAL-TECNICO-FUNCIONAL.md',2),
 ('fiscal_manual','Manual fiscal e contabilístico','docs/fiscal/MANUAL-PROCEDIMENTOS-FISCAIS-CONTABILISTICOS.md',3),
 ('document_models','Modelos de documentos e séries','docs/fiscal/CENTRAL-FISCAL-DOCUMENT-CONTROL.md',4),
 ('pgc','Plano Geral de Contas','docs/fiscal/CENTRAL-PGC-GOVERNANCE.md',5),
 ('reports_vat','Balancetes, IVA e relatórios','docs/fiscal/EXPORT-HISTORY.md',6),
 ('saft','Especificações e validação SAF-T Moz','docs/fiscal/SAFT-MOZ-READINESS.md',7),
 ('qa','Relatórios de testes e demonstração','docs/fiscal/QA-INTEGRITY-2026-12-02.md',8),
 ('security','Segurança, auditoria e isolamento','docs/fiscal/TENANT-ISOLATION.md',9),
 ('continuity','Backups, conservação e recuperação','docs/fiscal/BACKUP-CONTINUITY.md',10),
 ('version','Versão e manifesto da entrega','docs/fiscal/SOFTWARE-VERSION-CONTROL.md',11),
 ('at_correspondence','Correspondência e submissão do dossier','Arquivo externo a confirmar',12),
 ('at_decision','Decisão formal da AT — por verificar','Arquivo externo a confirmar',13)
$$;
revoke all on function pronto_private.certification_catalog() from public,anon,authenticated,service_role;
create table pronto_private.certification_events(
 revision bigint generated always as identity primary key,
 item_key text not null check(length(item_key) between 1 and 80 and item_key ~ '^[a-z][a-z0-9_-]*$'),
 title text not null check(length(btrim(title)) between 5 and 200),
 stage text not null check(stage in ('in_progress','evidence_recorded','corrections_required','submitted_declared','response_recorded')),
 source_reference text not null check(length(btrim(source_reference)) between 5 and 500),
 evidence_reference text not null check(length(btrim(evidence_reference)) between 5 and 500),
 version_reference text not null check(length(btrim(version_reference)) between 3 and 150),
 responsible_reference text not null check(length(btrim(responsible_reference)) between 3 and 150),
 due_date date check(isfinite(due_date)),
 reason text not null check(length(btrim(reason)) between 10 and 1000),
 actor_id uuid not null,
 recorded_at timestamptz not null default clock_timestamp()
);
create index certification_events_scope on pronto_private.certification_events(item_key,revision desc);
alter table pronto_private.certification_events enable row level security;
revoke all on pronto_private.certification_events from public,anon,authenticated,service_role;
revoke all on sequence pronto_private.certification_events_revision_seq from public,anon,authenticated,service_role;
create trigger certification_immutable before update or delete on pronto_private.certification_events for each row execute function pronto_private.guard_gl_posted();
create trigger certification_no_truncate before truncate on pronto_private.certification_events for each statement execute function pronto_private.guard_gl_posted();

create function pronto_private.admin_certification_record(p_key text,p_expected bigint,p_title text,p_stage text,p_source text,p_evidence text,p_version text,p_responsible text,p_due date,p_reason text) returns bigint
language plpgsql security definer set search_path='' as $$
declare prev pronto_private.certification_events%rowtype; title_value text; rev bigint;
begin
 if auth.uid() is null or not coalesce(pronto_private.is_ubuntu_super_admin(),false) then raise exception 'admin_required' using errcode='42501';end if;
 if p_key is null or length(p_key)>80 or p_expected is null or p_expected<0 or p_stage is null or p_stage not in ('in_progress','evidence_recorded','corrections_required','submitted_declared','response_recorded') or (p_due is not null and (not isfinite(p_due) or p_due<date '2000-01-01' or p_due>date '2100-12-31')) then raise exception 'certification_invalid';end if;
 perform pg_advisory_xact_lock(915042612);
 select * into prev from pronto_private.certification_events where item_key=p_key order by revision desc limit 1;
 if coalesce(prev.revision,0)<>p_expected then raise exception 'certification_conflict' using errcode='40001';end if;
 select c.title into title_value from pronto_private.certification_catalog() c where c.key=p_key;
 if title_value is not null then
  if p_title is not null then raise exception 'certification_invalid';end if;
 elsif p_key ~ '^at-[a-z0-9][a-z0-9-]{2,75}$' then
  if prev.revision is null then
   if p_title is null or length(btrim(p_title)) not between 5 and 200 then raise exception 'certification_invalid';end if;
   title_value:=btrim(p_title);
  else
   if p_title is not null then raise exception 'certification_invalid';end if;
   title_value:=prev.title;
  end if;
 else raise exception 'certification_invalid';end if;
 if p_source is null or p_evidence is null or p_version is null or p_responsible is null or p_reason is null then raise exception 'certification_invalid';end if;
 insert into pronto_private.certification_events(item_key,title,stage,source_reference,evidence_reference,version_reference,responsible_reference,due_date,reason,actor_id)
 values(p_key,title_value,p_stage,btrim(p_source),btrim(p_evidence),btrim(p_version),btrim(p_responsible),p_due,btrim(p_reason),auth.uid()) returning revision into rev;
 return rev;
end $$;

create function pronto_private.admin_certification(p_page integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare items jsonb; hist jsonb; n bigint; due_count bigint; reviewed_count bigint; platform jsonb; locked boolean; authorized_count bigint;
begin
 if auth.uid() is null or not coalesce(pronto_private.is_ubuntu_super_admin(),false) then raise exception 'admin_required' using errcode='42501';end if;
 if p_page is null or p_page not between 0 and 100000 then raise exception 'certification_invalid';end if;
 with latest as materialized(select distinct on(item_key) * from pronto_private.certification_events order by item_key,revision desc),
 catalog as (select c.key,c.title,c.reference_hint,c.position from pronto_private.certification_catalog() c union all select e.item_key,e.title,'Referência documental registada',1000 from latest e where e.item_key like 'at-%'),
 data as (select c.*,coalesce(e.revision,0) revision,e.stage,e.source_reference,e.evidence_reference,e.version_reference,e.responsible_reference,e.due_date,e.reason,e.recorded_at,
 (e.due_date is not null and e.due_date<(statement_timestamp() at time zone 'Africa/Maputo')::date and e.stage in ('in_progress','corrections_required')) overdue
 from catalog c left join latest e on e.item_key=c.key),
 paged as (select * from data order by position,key limit 30 offset p_page::bigint*30)
 select (select count(*) from data),(select count(*) from data where overdue),(select count(*) from data where stage in ('evidence_recorded','submitted_declared','response_recorded')),
 (select coalesce(jsonb_agg(to_jsonb(p)||jsonb_build_object('overdue',coalesce(p.overdue,false)) order by p.position,p.key),'[]'::jsonb) from paged p)
 into n,due_count,reviewed_count,items;
 select coalesce(jsonb_agg(to_jsonb(e) order by revision desc),'[]'::jsonb) into hist from(select * from pronto_private.certification_events order by revision desc limit 100)e;
 select jsonb_build_object('stage',stage,'version_reference',version_reference,'evidence_reference',evidence_reference,'recorded_at',recorded_at) into platform from pronto_private.fiscal_compliance_events where business_id is null order by revision desc limit 1;
 select exists(select 1 from pg_catalog.pg_trigger where tgrelid='pronto_private.fiscal_issue_release'::regclass and tgname='fiscal_preapproval_lock' and tgenabled in ('O','A')) into locked;
 select count(*) into authorized_count from pronto_private.fiscal_issue_release where enabled;
 return jsonb_build_object('page',p_page,'total',n,'overdue',due_count,'evidence_items',reviewed_count,'items',items,'history',hist,'platform',platform,'preapproval_locked',locked,'authorized_companies',authorized_count,'certification_verified',false,'checked_at',statement_timestamp());
end $$;
revoke all on function pronto_private.admin_certification(integer),pronto_private.admin_certification_record(text,bigint,text,text,text,text,text,text,date,text) from public,anon,authenticated,service_role;
grant execute on function pronto_private.admin_certification(integer),pronto_private.admin_certification_record(text,bigint,text,text,text,text,text,text,date,text) to authenticated;
create function public.pronto_admin_certification(p_page integer default 0) returns jsonb language sql stable security invoker set search_path='' as $$select pronto_private.admin_certification(p_page)$$;
create function public.pronto_admin_certification_record(p_key text,p_expected bigint,p_title text,p_stage text,p_source text,p_evidence text,p_version text,p_responsible text,p_due date,p_reason text) returns bigint language sql security invoker set search_path='' as $$select pronto_private.admin_certification_record(p_key,p_expected,p_title,p_stage,p_source,p_evidence,p_version,p_responsible,p_due,p_reason)$$;
revoke all on function public.pronto_admin_certification(integer),public.pronto_admin_certification_record(text,bigint,text,text,text,text,text,text,date,text) from public,anon,authenticated,service_role;
grant execute on function public.pronto_admin_certification(integer),public.pronto_admin_certification_record(text,bigint,text,text,text,text,text,text,date,text) to authenticated;
commit;
