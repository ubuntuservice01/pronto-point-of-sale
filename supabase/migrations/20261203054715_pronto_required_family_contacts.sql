alter table public.pronto_personal_profiles
 add column family1_name text not null default '',
 add column family1_relationship text not null default '',
 add column family1_phone text not null default '',
 add column family2_name text not null default '',
 add column family2_relationship text not null default '',
 add column family2_phone text not null default '';
-- Existing incomplete profiles remain readable, but new and updated rows must contain both contacts.
alter table public.pronto_personal_profiles add constraint personal_profile_family_contacts_required check (
 char_length(btrim(family1_name)) between 2 and 120 and char_length(btrim(family2_name)) between 2 and 120
 and char_length(btrim(family1_relationship)) between 2 and 80 and char_length(btrim(family2_relationship)) between 2 and 80
 and char_length(family1_phone)<=32 and family1_phone ~ '^[+0-9 ()-]+$'
 and char_length(family2_phone)<=32 and family2_phone ~ '^[+0-9 ()-]+$'
 and char_length(regexp_replace(family1_phone,'[^0-9]','','g')) between 7 and 15
 and char_length(regexp_replace(family2_phone,'[^0-9]','','g')) between 7 and 15
 and regexp_replace(family1_phone,'[^0-9]','','g') <> regexp_replace(family2_phone,'[^0-9]','','g')
) not valid;
create policy personal_profile_owner_read on public.pronto_personal_profiles
 for select to authenticated using (
 exists (select 1 from public.pronto_memberships m
 where m.user_id=pronto_personal_profiles.user_id and m.active
 and m.role in ('manager','cashier','stock','finance','kitchen','comanda')
 and pronto_private.member_role(m.business_id)='owner')
 );
