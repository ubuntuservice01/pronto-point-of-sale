-- Sales catalogue preferences are shared by the authorised operators of one branch.
create table public.pronto_sale_catalog_preferences (
  business_id uuid not null,
  branch_id uuid not null,
  favorite_product_ids uuid[] not null default '{}' check (
    cardinality(favorite_product_ids) <= 24 and array_position(favorite_product_ids, null) is null
  ),
  category_order text[] not null default '{}' check (array_position(category_order, null) is null),
  primary key (business_id, branch_id),
  foreign key (business_id, branch_id) references public.pronto_branches(business_id, id) on delete cascade
);
alter table public.pronto_sale_catalog_preferences enable row level security;
revoke all on public.pronto_sale_catalog_preferences from public, anon, authenticated;
grant select, insert, update on public.pronto_sale_catalog_preferences to authenticated;

create policy pronto_sale_catalog_read on public.pronto_sale_catalog_preferences
 for select to authenticated
 using (
  pronto_private.member_role(business_id) in ('owner','manager','cashier')
  and pronto_private.branch_allowed(business_id, branch_id)
 );
create policy pronto_sale_catalog_owner on public.pronto_sale_catalog_preferences
 for all to authenticated
 using (pronto_private.member_role(business_id) = 'owner')
 with check (
  pronto_private.member_role(business_id) = 'owner'
  and not exists (
   select 1 from unnest(favorite_product_ids) as favorite(id)
   where not exists (
    select 1 from public.pronto_products p
    where p.id=favorite.id
      and p.business_id=pronto_sale_catalog_preferences.business_id
      and p.branch_id=pronto_sale_catalog_preferences.branch_id
   )
  )
 );
