-- WO-005: konten halaman yang dikelola Master Owner (menu Marketing; tanpa menu utama baru).
-- BELUM dipasang pada database bersama preview/production tanpa persetujuan Founder. Pemulihan: 903_rollback_006.sql
begin;
create table public.mo_site_content(
  id bigint generated always as identity primary key,
  key text not null unique check (key ~ '^(about_vision|about_philosophy|layanan_(1[5-9]|2[0-9]|3[0-3]))$'),
  value text not null check (btrim(value)<>'' and length(value)<=4000),
  published boolean not null default false);
alter table public.mo_site_content enable row level security;
revoke all on public.mo_site_content from public, anon, authenticated;
grant select, insert, update, delete on public.mo_site_content to authenticated;
create policy owner_all on public.mo_site_content for all to authenticated using (public.mo_is_owner()) with check (public.mo_is_owner());
create trigger mo_site_content_audit after insert or update or delete on public.mo_site_content for each row execute function public.mo_write_audit();
create function public.mo_public_content() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) from public.mo_site_content where published
$$;
revoke all on function public.mo_public_content() from public, anon, authenticated;
grant execute on function public.mo_public_content() to anon, authenticated;
commit;
