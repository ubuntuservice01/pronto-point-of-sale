create table public.pronto_personal_profiles (
 user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
 phone text not null default '' check (char_length(phone)<=32 and phone ~ '^[+0-9 ()-]*$'),
 address text not null default '' check (char_length(address)<=300),
 avatar text not null default '' check (char_length(avatar)<=48000 and (avatar='' or avatar ~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]+={0,2}$'))
);
alter table public.pronto_personal_profiles enable row level security;
revoke all on public.pronto_personal_profiles from public, anon, authenticated;
grant select, insert, update on public.pronto_personal_profiles to authenticated;
create policy personal_profile_select on public.pronto_personal_profiles for select to authenticated using ((select auth.uid())=user_id);
create policy personal_profile_insert on public.pronto_personal_profiles for insert to authenticated with check ((select auth.uid())=user_id);
create policy personal_profile_update on public.pronto_personal_profiles for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
comment on table public.pronto_personal_profiles is 'Private personal contact details and compact avatar, separate from business roles, fiscal identity and authentication phone.';
