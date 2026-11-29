-- The optional NUIT follows the existing business identity permissions.
alter table public.pronto_document_settings
 add column nuit text not null default '' check (nuit = '' or nuit ~ '^[0-9]{9}$');
