-- 8.7 preparation: exact UTF-8 snapshot from the existing immutable record.
-- No external API, no secret, no signature creation or fiscal authorization.
begin;
create function pronto_private.fiscal_signature_snapshot_v1(p_business uuid,p_document uuid) returns text
language sql stable security invoker set search_path='' set timezone='UTC' set datestyle='ISO, YMD' as $$
 select jsonb_build_object('format','pronto-fiscal-snapshot-v1','document',to_jsonb(d))::text
 from public.pronto_issued_fiscal_documents d
 where d.business_id=p_business and d.id=p_document
$$;
revoke all on function pronto_private.fiscal_signature_snapshot_v1(uuid,uuid) from public,anon,authenticated,service_role;
comment on function pronto_private.fiscal_signature_snapshot_v1(uuid,uuid) is 'Internal preparation only. Snapshot bytes must be preserved exactly; do not expose customer data or private signing credentials. Not an AT-approved serialization.';
commit;
