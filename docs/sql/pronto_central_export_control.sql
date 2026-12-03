-- 7.8 - governance of existing export standards, NOT official SAF-T implementation.
begin;
create table pronto_private.export_standard_reviews(
 revision bigint generated always as identity primary key,
 report_kind text not null check(report_kind in ('invoice_register','correction_register','monthly_fiscal_maps','vat_assessment','trial_balance','journal','ledger','internal_fiscal_source','experimental_fiscal_xml','official_saft_moz')),
 stage text not null check(stage in ('review_requested','review_recorded','corrections_required')),
 version_reference text not null check(length(btrim(version_reference)) between 3 and 150),
 evidence_reference text not null check(length(btrim(evidence_reference)) between 5 and 500),
 reason text not null check(length(btrim(reason)) between 10 and 1000),
 actor_id uuid not null,
 recorded_at timestamptz not null default clock_timestamp()
);
create index export_standard_review_idx on pronto_private.export_standard_reviews(report_kind,revision desc);
alter table pronto_private.export_standard_reviews enable row level security;
revoke all on pronto_private.export_standard_reviews from public,anon,authenticated,service_role;
revoke all on sequence pronto_private.export_standard_reviews_revision_seq from public,anon,authenticated,service_role;
create trigger export_standard_immutable before update or delete on pronto_private.export_standard_reviews for each row execute function pronto_private.guard_gl_posted();
create trigger export_standard_no_truncate before truncate on pronto_private.export_standard_reviews for each statement execute function pronto_private.guard_gl_posted();

create function pronto_private.admin_export_control() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare catalog jsonb; history jsonb; total bigint;
begin
 if auth.uid() is null or not coalesce(pronto_private.is_ubuntu_super_admin(),false) then raise exception 'admin_required' using errcode='42501';end if;
 with kinds as (select kind,pos from unnest(array['invoice_register','correction_register','monthly_fiscal_maps','vat_assessment','trial_balance','journal','ledger','internal_fiscal_source','experimental_fiscal_xml','official_saft_moz']::text[]) with ordinality as t(kind,pos)),
 stats as (select report_kind,count(*) as n,count(distinct business_id) as businesses from public.pronto_fiscal_export_history group by report_kind),
 formats as (select report_kind,jsonb_object_agg(file_format,n) as counts from(select report_kind,file_format,count(*) as n from public.pronto_fiscal_export_history group by report_kind,file_format)x group by report_kind)
 select jsonb_agg(jsonb_build_object('kind',k.kind,'revision',coalesce(e.revision,0),'stage',e.stage,'version_reference',e.version_reference,'evidence_reference',e.evidence_reference,'reason',e.reason,'recorded_at',e.recorded_at,'exports',coalesce(s.n,0),'businesses',coalesce(s.businesses,0),'formats',coalesce(f.counts,'{}'::jsonb)) order by k.pos)
 into catalog from kinds k left join stats s on s.report_kind=k.kind left join formats f on f.report_kind=k.kind
 left join lateral(select * from pronto_private.export_standard_reviews where report_kind=k.kind order by revision desc limit 1)e on true;
 select count(*) into total from public.pronto_fiscal_export_history;
 select coalesce(jsonb_agg(to_jsonb(x) order by revision desc),'[]'::jsonb) into history from(select * from pronto_private.export_standard_reviews order by revision desc limit 100)x;
 return jsonb_build_object('catalog',catalog,'history',history,'total',total,'official_saft_enabled',false,'submission_enabled',false,'checked_at',statement_timestamp());
end $$;

create function pronto_private.admin_export_review(p_kind text,p_expected bigint,p_stage text,p_version text,p_evidence text,p_reason text) returns bigint
language plpgsql security definer set search_path='' as $$
declare prev bigint; rev bigint;
begin
 if auth.uid() is null or not coalesce(pronto_private.is_ubuntu_super_admin(),false) then raise exception 'admin_required' using errcode='42501';end if;
 if p_kind is null or p_kind not in ('invoice_register','correction_register','monthly_fiscal_maps','vat_assessment','trial_balance','journal','ledger','internal_fiscal_source','experimental_fiscal_xml','official_saft_moz') or p_expected is null or p_expected<0 or p_stage is null or p_stage not in ('review_requested','review_recorded','corrections_required') or p_version is null or length(btrim(p_version)) not between 3 and 150 or p_evidence is null or length(btrim(p_evidence)) not between 5 and 500 or p_reason is null or length(btrim(p_reason)) not between 10 and 1000 then raise exception 'export_review_invalid';end if;
 perform pg_advisory_xact_lock(915042610);
 select coalesce(max(revision),0) into prev from pronto_private.export_standard_reviews where report_kind=p_kind;
 if prev<>p_expected then raise exception 'export_review_conflict' using errcode='40001';end if;
 insert into pronto_private.export_standard_reviews(report_kind,stage,version_reference,evidence_reference,reason,actor_id) values(p_kind,p_stage,btrim(p_version),btrim(p_evidence),btrim(p_reason),auth.uid()) returning revision into rev;
 return rev;
end $$;
revoke all on function pronto_private.admin_export_control(),pronto_private.admin_export_review(text,bigint,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function pronto_private.admin_export_control(),pronto_private.admin_export_review(text,bigint,text,text,text,text) to authenticated;
create function public.pronto_admin_export_control() returns jsonb language sql stable security invoker set search_path='' as $$select pronto_private.admin_export_control()$$;
create function public.pronto_admin_export_review(p_kind text,p_expected bigint,p_stage text,p_version text,p_evidence text,p_reason text) returns bigint language sql security invoker set search_path='' as $$select pronto_private.admin_export_review(p_kind,p_expected,p_stage,p_version,p_evidence,p_reason)$$;
revoke all on function public.pronto_admin_export_control(),public.pronto_admin_export_review(text,bigint,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.pronto_admin_export_control(),public.pronto_admin_export_review(text,bigint,text,text,text,text) to authenticated;
commit;
