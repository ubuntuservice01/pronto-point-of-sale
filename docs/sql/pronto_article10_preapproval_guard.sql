-- 8.12 — fail-closed pre-homologation barrier; not a permanent fiscal runtime.
-- A separate reviewed migration must replace this barrier after end-to-end AT validation.
begin;
lock table pronto_private.fiscal_issue_release in share row exclusive mode;
lock table public.pronto_issued_fiscal_documents in share row exclusive mode;
lock table public.pronto_fiscal_series in share row exclusive mode;
do $$ begin
 if exists(select 1 from pronto_private.fiscal_issue_release where enabled)
 or exists(select 1 from public.pronto_issued_fiscal_documents)
 or exists(select 1 from public.pronto_fiscal_series where last_number<>0) then
 raise exception 'article10_existing_fiscal_activity_requires_review';
 end if;
end $$;
create function pronto_private.guard_article10_preapproval_release() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if new.enabled is distinct from false then
  raise exception 'article10_official_integration_not_ready' using errcode='42501';
 end if;
 return new;
end $$;
create function pronto_private.guard_article10_preapproval_document() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 raise exception 'article10_official_integration_not_ready' using errcode='42501';
end $$;
create function pronto_private.guard_article10_preapproval_counter() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
  if new.last_number is distinct from 0::bigint then raise exception 'article10_official_integration_not_ready' using errcode='42501';end if;
 elsif new.last_number is distinct from old.last_number then
  raise exception 'article10_official_integration_not_ready' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function pronto_private.guard_article10_preapproval_release() from public,anon,authenticated,service_role;
revoke all on function pronto_private.guard_article10_preapproval_document() from public,anon,authenticated,service_role;
revoke all on function pronto_private.guard_article10_preapproval_counter() from public,anon,authenticated,service_role;
create trigger a00_article10_preapproval_release before insert or update on pronto_private.fiscal_issue_release for each row execute function pronto_private.guard_article10_preapproval_release();
create trigger a00_article10_preapproval_document before insert on public.pronto_issued_fiscal_documents for each row execute function pronto_private.guard_article10_preapproval_document();
create trigger a00_article10_preapproval_counter before insert or update on public.pronto_fiscal_series for each row execute function pronto_private.guard_article10_preapproval_counter();
commit;
