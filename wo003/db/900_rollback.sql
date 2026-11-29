-- Rollback WO-003. MENGHAPUS seluruh data mo_. Ekspor backup dari menu Administration lebih dulu.
-- Bucket mo-media / mo-masters: kosongkan dan hapus lewat dashboard Storage.
begin;
drop policy if exists mo_owner_files on storage.objects; drop policy if exists mo_public_media on storage.objects;
drop table if exists public.mo_audit, public.mo_sponsors, public.mo_licenses, public.mo_media, public.mo_parameters, public.mo_masters, public.mo_specs, public.mo_variants, public.mo_product_private, public.mo_products, public.mo_suppliers, public.mo_categories, public.mo_divisions, public.mo_owners cascade;
drop function if exists public.mo_public_catalog(boolean), public.mo_public_sponsors(), public.mo_media_is_public(text), public.mo_write_audit(), public.mo_product_guard(), public.mo_is_owner();
commit;
