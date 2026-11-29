-- These preferences control shared menu visibility. Existing role and branch policies still apply.
create table public.pronto_business_module_preferences (
  business_id uuid primary key references public.pronto_businesses(id) on delete cascade,
  enabled_modules text[] not null check (
    enabled_modules <@ array['restaurant','purchases','credit','expenses','stock_movements']::text[]
    and cardinality(enabled_modules) <= 5
  )
);

alter table public.pronto_business_module_preferences enable row level security;
revoke all on public.pronto_business_module_preferences from public, anon, authenticated;
grant select, insert, update on public.pronto_business_module_preferences to authenticated;

create policy pronto_business_modules_read on public.pronto_business_module_preferences
 for select to authenticated
 using (pronto_private.member_role(business_id) is not null);
create policy pronto_business_modules_insert on public.pronto_business_module_preferences
 for insert to authenticated
 with check (pronto_private.member_role(business_id) = 'owner');
create policy pronto_business_modules_update on public.pronto_business_module_preferences
 for update to authenticated
 using (pronto_private.member_role(business_id) = 'owner')
 with check (pronto_private.member_role(business_id) = 'owner');
