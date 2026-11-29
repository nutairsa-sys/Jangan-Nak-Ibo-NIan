-- Tiruan minimal Supabase untuk uji lokal. JANGAN dijalankan di Supabase.
create role anon nologin; create role authenticated nologin;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
create schema auth; create table auth.users(id uuid primary key, email text unique, email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
grant usage on schema auth to anon, authenticated;
create schema storage; create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(bucket_id text references storage.buckets(id), name text, primary key(bucket_id,name));
alter table storage.objects enable row level security; grant usage on schema storage to anon, authenticated; grant select,insert,update,delete on storage.objects to anon, authenticated;
-- Tabel lama tiruan, untuk membuktikan migrasi/rollback tidak menyentuhnya.
create table public.products(id int primary key, name text); insert into public.products values (1,'data lama');
