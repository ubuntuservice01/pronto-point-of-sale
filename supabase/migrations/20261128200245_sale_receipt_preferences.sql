-- Print defaults belong to the business. The register may still override the paper locally.
create table public.pronto_sale_receipt_preferences (
  business_id uuid primary key references public.pronto_businesses(id) on delete cascade,
  paper_format text not null default '80' check (paper_format in ('58','80','a4')),
  show_logo boolean not null default true,
  footer_note text not null default '' check (length(footer_note) <= 250)
);
alter table public.pronto_sale_receipt_preferences enable row level security;
revoke all on public.pronto_sale_receipt_preferences from public, anon, authenticated;
grant select, insert, update on public.pronto_sale_receipt_preferences to authenticated;

create policy pronto_sale_receipt_read on public.pronto_sale_receipt_preferences
 for select to authenticated
 using (pronto_private.member_role(business_id) in ('owner','manager','cashier'));
create policy pronto_sale_receipt_owner on public.pronto_sale_receipt_preferences
 for all to authenticated
 using (pronto_private.member_role(business_id) = 'owner')
 with check (pronto_private.member_role(business_id) = 'owner');
