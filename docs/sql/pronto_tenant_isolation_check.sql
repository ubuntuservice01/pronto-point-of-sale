-- Read-only acceptance baseline, run in the authorised SQL console (no JWT impersonation).
select count(*) filter(where convalidated) as validated_tenant_fks
from pg_constraint where conname like 'tenant_scope_fk_%' and contype='f';
select n.nspname as schema,count(*) as tables,
 count(*) filter(where c.relrowsecurity) as with_rls,
 count(*) filter(where has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')) as anon_direct,
 count(*) filter(where has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')) as authenticated_direct
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname in ('public','pronto_private') and c.relkind='r' group by n.nspname;
select count(*) as public_buckets from storage.buckets where public;
select auth.uid() is null as no_session,count(*) as branches,
 count(*) filter(where pronto_private.branch_allowed(business_id,id)) as allowed
from public.pronto_branches;
select count(*) as fiscal_releases from pronto_private.fiscal_issue_release where enabled;
select count(*) as valid_audit_chains from public.pronto_businesses
where (pronto_private.audit_chain_check_internal(id)->>'valid')::boolean;
