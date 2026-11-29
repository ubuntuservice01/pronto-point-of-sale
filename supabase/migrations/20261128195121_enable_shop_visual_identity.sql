-- The store may opt in to displaying its existing document identity in the commercial workspace.
-- Writes continue to use the owner policy on pronto_document_settings.
alter table public.pronto_document_settings
  add column app_branding_enabled boolean not null default false;
