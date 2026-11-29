-- Dedicated restaurant profiles can discover their own active membership.
-- Commercial tables and RPCs continue to deny these roles through member_role.
create policy restaurant_staff_own_membership_read
 on public.pronto_memberships for select to authenticated
 using (
  user_id=(select auth.uid())
  and active
  and role in ('kitchen','comanda')
  and pronto_private.my_access_status(business_id)->>'allowed'='true'
 );
