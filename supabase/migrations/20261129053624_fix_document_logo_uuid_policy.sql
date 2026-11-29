-- Storage paths contain two complete UUIDs, followed by the image extension.
alter policy pronto_document_logo_read on storage.objects
 using (
  bucket_id = 'pronto-document-logos'
  and case when name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](png|jpg|webp)$'
   then pronto_private.member_role(split_part(name,'/',1)::uuid) is not null
   else false end
 );

alter policy pronto_document_logo_upload on storage.objects
 with check (
  bucket_id = 'pronto-document-logos'
  and case when name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](png|jpg|webp)$'
   then pronto_private.member_role(split_part(name,'/',1)::uuid) = 'owner'
   else false end
 );
