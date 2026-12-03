-- 7.7 - read-only fiscal surveillance, independent of authorization and issuance.
begin;
create table pronto_private.fiscal_monitor_runs(
 id bigint generated always as identity primary key,
 checked_at timestamptz not null,
 businesses_checked bigint not null check(businesses_checked>=0),
 series_checked bigint not null check(series_checked>=0),
 findings jsonb not null check(jsonb_typeof(findings)='array')
);
alter table pronto_private.fiscal_monitor_runs enable row level security;
revoke all on pronto_private.fiscal_monitor_runs from public,anon,authenticated,service_role;
revoke all on sequence pronto_private.fiscal_monitor_runs_id_seq from public,anon,authenticated,service_role;
create trigger fiscal_monitor_immutable before update or delete on pronto_private.fiscal_monitor_runs for each row execute function pronto_private.guard_gl_posted();
create trigger fiscal_monitor_no_truncate before truncate on pronto_private.fiscal_monitor_runs for each statement execute function pronto_private.guard_gl_posted();

-- A single statement snapshot, no customer identities or transaction amounts.
create function pronto_private.fiscal_monitor_collect() returns jsonb
language sql stable security invoker set search_path='' as $$
 with business_checks as materialized (
 select b.id,b.name, b.status='active' and b.archived_at is null and b.removed_at is null as active_scope,
 coalesce(r.enabled,false) as enabled,pronto_private.audit_chain_check_internal(b.id) as chain
 from public.pronto_businesses b left join pronto_private.fiscal_issue_release r on r.business_id=b.id
 ), series_checks as materialized (
 select s.id,s.business_id,s.document_type,s.series_code,
 pronto_private.fiscal_series_health(s.last_number,count(d.id),count(distinct d.sequence_number),
 count(distinct d.sequence_number) filter(where d.sequence_number between 1 and s.last_number),
 count(d.id) filter(where d.sequence_number not between 1 and s.last_number),
 count(d.id) filter(where d.business_id is distinct from s.business_id or d.document_type is distinct from s.document_type or d.series_code is distinct from s.series_code or (s.branch_id is not null and d.branch_id is distinct from s.branch_id) or extract(year from d.document_date)::int<>s.fiscal_year or d.document_number is distinct from (d.document_type||' '||d.series_code||'/'||d.sequence_number::text) or (d.document_type in ('RC','NC','ND') and not exists(select 1 from public.pronto_issued_fiscal_documents o where o.id=d.original_document_id and o.business_id=d.business_id and o.document_type in ('FT','FR'))))) as health
 from public.pronto_fiscal_series s left join public.pronto_issued_fiscal_documents d on d.series_id=s.id group by s.id
 ), findings as (
 select 'audit_chain_invalid'::text code,'critical'::text severity,b.id business_id,b.name business_name,null::uuid series_id,null::text series_label,1::bigint occurrences
 from business_checks b where (b.chain->>'valid')::boolean is distinct from true
 union all
 select 'preapproval_release','critical',b.id,b.name,null,null,1 from business_checks b where b.enabled and exists(select 1 from pg_catalog.pg_trigger where tgrelid='pronto_private.fiscal_issue_release'::regclass and tgname='fiscal_preapproval_lock' and tgenabled in ('O','A'))
 union all
 select 'inactive_release','high',b.id,b.name,null,null,1 from business_checks b where b.enabled and b.active_scope is distinct from true
 union all
 select 'orphan_document','critical',d.business_id,b.name,null,null,count(*) from public.pronto_issued_fiscal_documents d left join public.pronto_businesses b on b.id=d.business_id left join public.pronto_fiscal_series s on s.id=d.series_id where s.id is null group by d.business_id,b.name
 union all
 select v.code,v.severity,s.business_id,b.name,s.id,s.document_type||' '||s.series_code,v.n from series_checks s left join public.pronto_businesses b on b.id=s.business_id
 cross join lateral (values ('duplicate_numbers','critical',(s.health->>'duplicate_numbers')::bigint),('missing_numbers','high',(s.health->>'missing_numbers')::bigint),('outside_range','high',(s.health->>'outside_range')::bigint),('metadata_mismatch','high',(s.health->>'metadata_mismatch')::bigint)) v(code,severity,n) where v.n>0
 )
 select jsonb_build_object('businesses_checked',(select count(*) from business_checks),'series_checked',(select count(*) from series_checks),'findings',coalesce((select jsonb_agg(to_jsonb(f) order by f.severity,f.business_id,f.series_id,f.code) from findings f),'[]'::jsonb))
$$;
revoke all on function pronto_private.fiscal_monitor_collect() from public,anon,authenticated,service_role;

-- Only a privileged scheduled database role can run this. No exposed write RPC.
create function pronto_private.fiscal_monitor_scan() returns bigint
language plpgsql security invoker set search_path='' as $$
declare result jsonb; run_id bigint; checked timestamptz;
begin
 if not pg_try_advisory_xact_lock(915042609) then raise exception 'fiscal_monitor_busy';end if;
 checked:=clock_timestamp();
 result:=pronto_private.fiscal_monitor_collect();
 insert into pronto_private.fiscal_monitor_runs(checked_at,businesses_checked,series_checked,findings)
 values(checked,(result->>'businesses_checked')::bigint,(result->>'series_checked')::bigint,result->'findings') returning id into run_id;
 return run_id;
end $$;
revoke all on function pronto_private.fiscal_monitor_scan() from public,anon,authenticated,service_role;

create function pronto_private.admin_fiscal_monitor(p_page integer default 0,p_run bigint default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare latest pronto_private.fiscal_monitor_runs%rowtype; selected pronto_private.fiscal_monitor_runs%rowtype; hist jsonb; items jsonb; total bigint:=0; critical_count bigint:=0; high_count bigint:=0;
begin
 if auth.uid() is null or not coalesce(pronto_private.is_ubuntu_super_admin(),false) then raise exception 'admin_required' using errcode='42501';end if;
 if p_page is null or p_page not between 0 and 100000 or (p_run is not null and p_run<1) then raise exception 'monitor_invalid';end if;
 select * into latest from pronto_private.fiscal_monitor_runs order by id desc limit 1;
 if p_run is null then selected:=latest;else select * into selected from pronto_private.fiscal_monitor_runs where id=p_run;if not found then raise exception 'monitor_run_missing';end if;end if;
 if selected.id is not null then
  select count(*),count(*) filter(where f->>'severity'='critical'),count(*) filter(where f->>'severity'='high') into total,critical_count,high_count from jsonb_array_elements(selected.findings) f;
 end if;
 select coalesce(jsonb_agg(f order by pos),'[]'::jsonb) into items from (select f,pos from jsonb_array_elements(coalesce(selected.findings,'[]'::jsonb)) with ordinality a(f,pos) order by pos limit 50 offset p_page::bigint*50)x;
 select coalesce(jsonb_agg(to_jsonb(x) order by id desc),'[]'::jsonb) into hist from (select id,checked_at,businesses_checked,series_checked,jsonb_array_length(findings) as total from pronto_private.fiscal_monitor_runs order by id desc limit 20)x;
 return jsonb_build_object('page',p_page,'total',total,'critical',critical_count,'high',high_count,'items',items,'history',hist,
 'latest_at',latest.checked_at,'stale',latest.id is null or latest.checked_at < statement_timestamp()-interval '75 minutes',
 'selected',case when selected.id is null then null else jsonb_build_object('id',selected.id,'checked_at',selected.checked_at,'businesses_checked',selected.businesses_checked,'series_checked',selected.series_checked) end);
end $$;
revoke all on function pronto_private.admin_fiscal_monitor(integer,bigint) from public,anon,authenticated,service_role;
grant execute on function pronto_private.admin_fiscal_monitor(integer,bigint) to authenticated;
create function public.pronto_admin_fiscal_monitor(p_page integer default 0,p_run bigint default null) returns jsonb language sql stable security invoker set search_path='' as $$select pronto_private.admin_fiscal_monitor(p_page,p_run)$$;
revoke all on function public.pronto_admin_fiscal_monitor(integer,bigint) from public,anon,authenticated,service_role;
grant execute on function public.pronto_admin_fiscal_monitor(integer,bigint) to authenticated;
commit;
