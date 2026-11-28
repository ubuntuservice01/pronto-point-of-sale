-- Per-role navigation preferences for the commercial workspace.
create table public.pronto_shop_navigation_preferences (
  business_id uuid not null references public.pronto_businesses(id) on delete cascade,
  role text not null check (role in ('owner','manager','cashier','stock','finance')),
  start_view text,
  shortcut_views text[] not null default '{}',
  primary key (business_id, role),
  check (
    cardinality(shortcut_views) <= 3
    and array_position(shortcut_views, null) is null
    and array_position(shortcut_views, 'sell') is null
    and (array_remove(array[start_view], null) || shortcut_views) <@ array[
      'sell','products','cash','history','customers','debts','suppliers','purchases','expenses',
      'held','returns','pharmacy','trace','inventory','stock_check','alerts','shopping_list',
      'reports','transfers','restock','stock_usage','restaurant','kitchen','counter'
    ]::text[]
  )
);

alter table public.pronto_shop_navigation_preferences enable row level security;
revoke all on public.pronto_shop_navigation_preferences from public, anon, authenticated;
grant select, insert, update on public.pronto_shop_navigation_preferences to authenticated;

create policy pronto_shop_navigation_read on public.pronto_shop_navigation_preferences
 for select to authenticated
 using (pronto_private.member_role(business_id) in ('owner',role));
create policy pronto_shop_navigation_insert on public.pronto_shop_navigation_preferences
 for insert to authenticated
 with check (pronto_private.member_role(business_id) = 'owner');
create policy pronto_shop_navigation_update on public.pronto_shop_navigation_preferences
 for update to authenticated
 using (pronto_private.member_role(business_id) = 'owner')
 with check (pronto_private.member_role(business_id) = 'owner');
