-- No production accounting before the existing privileged fiscal release.
-- No authorization is granted by this migration.
create function pronto_private.guard_gl_release() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_table_name='pronto_gl_posting_config' then
  if new.enabled is false then return new;end if;
 end if;
 if not exists(select 1 from pronto_private.fiscal_issue_release r where r.business_id=new.business_id and r.enabled) then
  raise exception 'gl_release_not_authorized';
 end if;
 return new;
end $$;
revoke all on function pronto_private.guard_gl_release() from public,anon,authenticated,service_role;
create trigger gl_config_release_guard before insert or update on public.pronto_gl_posting_config for each row execute function pronto_private.guard_gl_release();
create trigger gl_entry_release_guard before insert on public.pronto_gl_entries for each row execute function pronto_private.guard_gl_release();
create function pronto_private.gl_release_status(p_business uuid) returns boolean language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'gl_access_denied';end if;
 return exists(select 1 from pronto_private.fiscal_issue_release r where r.business_id=p_business and r.enabled);
end $$;
revoke all on function pronto_private.gl_release_status(uuid) from public,anon,authenticated,service_role;
grant execute on function pronto_private.gl_release_status(uuid) to authenticated;
create function public.pronto_gl_release_status(p_business uuid) returns boolean language sql stable security invoker set search_path='' as $$select pronto_private.gl_release_status(p_business)$$;
revoke all on function public.pronto_gl_release_status(uuid) from public,anon,authenticated,service_role;
grant execute on function public.pronto_gl_release_status(uuid) to authenticated;
comment on function pronto_private.guard_gl_release() is 'Accounting preparation only until privileged fiscal release. Revocation also blocks new postings, including manual operations.';
