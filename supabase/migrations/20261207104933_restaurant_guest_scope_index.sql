-- Cover both composite scope foreign keys for QR lookup and occupancy closure.
-- Existing single-column indexes still support tab and actor operations.
create index restaurant_guests_scope
 on pronto_private.restaurant_guest_sessions(business_id,branch_id,table_id,tab_id);
