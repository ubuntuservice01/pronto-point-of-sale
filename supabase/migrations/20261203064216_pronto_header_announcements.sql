create table public.pronto_header_announcements(
 scope_key text primary key,
 business_id uuid references public.pronto_businesses(id),
 message text not null default '' check(char_length(message)<=240),
 updated_at timestamptz not null default now(),
 updated_by uuid not null default auth.uid() references auth.users(id),
 check((business_id is null and scope_key='global') or (business_id is not null and scope_key=business_id::text))
);
alter table public.pronto_header_announcements enable row level security;
revoke all on public.pronto_header_announcements from public,anon,authenticated;
grant select on public.pronto_header_announcements to authenticated;
grant insert(scope_key,business_id,message),update(message) on public.pronto_header_announcements to authenticated;
create policy header_announcements_read on public.pronto_header_announcements for select to authenticated using(
 pronto_private.is_ubuntu_super_admin() or (business_id is null and (select auth.uid()) is not null) or (business_id is not null and pronto_private.member_role(business_id) is not null));
create policy header_announcements_insert on public.pronto_header_announcements for insert to authenticated with check(
 (business_id is null and pronto_private.is_ubuntu_super_admin()) or (business_id is not null and pronto_private.member_role(business_id)='owner'));
create policy header_announcements_update on public.pronto_header_announcements for update to authenticated using(
 (business_id is null and pronto_private.is_ubuntu_super_admin()) or (business_id is not null and pronto_private.member_role(business_id)='owner')) with check(
 (business_id is null and pronto_private.is_ubuntu_super_admin()) or (business_id is not null and pronto_private.member_role(business_id)='owner'));
create function pronto_private.header_announcement_stamp() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 new.message=btrim(new.message);new.updated_at=now();new.updated_by=(select auth.uid());return new;
end $$;
revoke all on function pronto_private.header_announcement_stamp() from public,anon,authenticated;
create trigger header_announcement_stamp before insert or update on public.pronto_header_announcements for each row execute function pronto_private.header_announcement_stamp();
