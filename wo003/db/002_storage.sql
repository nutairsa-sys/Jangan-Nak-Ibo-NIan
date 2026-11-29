-- Bucket privat + kebijakan akses. Jalankan setelah 001.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
  ('mo-media','mo-media',false,52428800,array['image/png','image/jpeg','image/webp','video/mp4','video/webm']),
  ('mo-masters','mo-masters',false,52428800,null);
create policy mo_owner_files on storage.objects for all to authenticated
  using (bucket_id in ('mo-media','mo-masters') and public.mo_is_owner()) with check (bucket_id in ('mo-media','mo-masters') and public.mo_is_owner());
create policy mo_public_media on storage.objects for select to anon, authenticated using (bucket_id='mo-media' and public.mo_media_is_public(name));
commit;
