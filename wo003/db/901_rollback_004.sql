-- Rollback 004. MENGHAPUS seluruh data layanan konsumen & bookstore. Unduh backup lebih dulu.
-- Bucket cs-docs dikosongkan dan dihapus lewat dashboard Storage. mo_write_audit versi baru tetap kompatibel dan dibiarkan.
begin;
drop policy if exists cs_docs_insert on storage.objects; drop policy if exists cs_docs_read on storage.objects;
drop table if exists public.cs_request_files, public.cs_requests, public.cs_offers, public.cs_items, public.cs_entitlements, public.cs_results, public.cs_configurations, public.cs_consultations, public.cs_activity, public.cs_profiles, public.cs_members, public.mo_books, public.mo_publishers, public.mo_authors cascade;
drop trigger if exists mo_products_revision on public.mo_products; drop trigger if exists mo_specs_rev on public.mo_specs; drop trigger if exists mo_variants_rev on public.mo_variants; drop trigger if exists mo_parameters_rev on public.mo_parameters; drop trigger if exists mo_parameters_guard on public.mo_parameters;
drop function if exists public.mo_parameter_guard(), public.mo_product_revision(), public.mo_child_revision(), public.cs_is_member(), public.cs_register_member(text,boolean), public.cs_member_list(),
  public.cs_public_parameters(text), public.cs_save_configuration(text,text,jsonb), public.cs_may_read_result(bigint), public.cs_current_snapshot(bigint,bigint),
  public.cs_add_item(text,text,text,bigint,bigint,text,text,int), public.cs_item_guard(), public.cs_my_items(), public.cs_submit_offer(bigint,numeric,text), public.cs_offer_guard(), public.cs_respond_offer(bigint,boolean),
  public.cs_create_request(text,text,numeric,boolean), public.cs_request_guard(), public.cs_approve_request(bigint,boolean,numeric,text), public.cs_owns_request(bigint), public.cs_log(), public.cs_my_data(), public.cs_my_configurations(), public.cs_note_session(text);
create or replace function public.mo_public_catalog(p_include_test boolean default false) returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'slug',p.slug,'name',p.name,'division',d.name,'summary',p.summary,'description',p.description,'price',p.sell_price,'price_note',p.price_note,'is_test',p.is_test,
    'specs',(select coalesce(jsonb_agg(jsonb_build_object('label',s.label,'value',s.value,'unit',s.unit) order by s.sort,s.id),'[]'::jsonb) from public.mo_specs s where s.product_id=p.id),
    'variants',(select coalesce(jsonb_agg(jsonb_build_object('name',v.name,'price',v.sell_price) order by v.id),'[]'::jsonb) from public.mo_variants v where v.product_id=p.id),
    'media',(select coalesce(jsonb_agg(jsonb_build_object('kind',m.kind,'path',m.storage_path,'url',m.url,'caption',m.caption) order by m.sort,m.id),'[]'::jsonb) from public.mo_media m where m.product_id=p.id and m.is_public)
  ) order by p.published_at desc),'[]'::jsonb)
  from public.mo_products p left join public.mo_divisions d on d.id=p.division_id where p.status='published' and (p_include_test or not p.is_test)
$$;
delete from public.mo_media where kind='document';
alter table public.mo_media drop constraint mo_media_kind_check, drop constraint mo_media_check, drop column nature;
alter table public.mo_media add constraint mo_media_kind_check check (kind in ('image','video')),
  add constraint mo_media_check check ((kind='image' and storage_path is not null and url is null) or (kind='video' and (storage_path is not null) <> (url is not null)));
update storage.buckets set allowed_mime_types = array['image/png','image/jpeg','image/webp','video/mp4','video/webm'] where id='mo-media';
alter table public.mo_parameters drop constraint mo_parameters_range, drop column min_value, drop column max_value, drop column is_required, drop column depends_on, drop column depends_value, drop column sort;
alter table public.mo_products drop column benefits, drop column drawbacks, drop column usage_terms, drop column limitations, drop column extra_costs, drop column availability, drop column revision;
commit;
