-- Menghapus konten halaman (data ikut terhapus: cadangkan dahulu).
begin;
drop function if exists public.mo_public_content();
drop table if exists public.mo_site_content;
commit;
