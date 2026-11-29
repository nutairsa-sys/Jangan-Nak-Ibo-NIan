-- NUTAIRSA WO-003 · Fondasi Master Owner. HANYA menambah objek berawalan mo_. Tidak mengubah tabel lama.
begin;

create table public.mo_owners(user_id uuid primary key references auth.users(id) on delete cascade, created_at timestamptz not null default now());

create function public.mo_is_owner() returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.mo_owners o where o.user_id = auth.uid()) $$;

create table public.mo_divisions(id bigint generated always as identity primary key, code text not null unique, name text not null,
  kind text not null default 'registry' check (kind in ('registry','tambahan')), sort int not null default 0, is_active boolean not null default true);
create table public.mo_categories(id bigint generated always as identity primary key, division_id bigint references public.mo_divisions(id),
  catalog text not null check (catalog in ('layanan','fabrikasi')), name text not null check (btrim(name)<>''), is_active boolean not null default true, unique(catalog,name));
create table public.mo_suppliers(id bigint generated always as identity primary key, name text not null check (btrim(name)<>''), contact text, phone text, region text, notes text, is_active boolean not null default true);
create table public.mo_products(id bigint generated always as identity primary key,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'), code text unique, name text not null check (btrim(name)<>''),
  division_id bigint references public.mo_divisions(id), category_id bigint references public.mo_categories(id),
  summary text not null default '', description text not null default '',
  status text not null default 'draft' check (status in ('draft','development','review','approved','published','archived')),
  sell_price numeric(16,2) check (sell_price >= 0), price_note text not null default '', is_test boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), published_at timestamptz);
create table public.mo_product_private(product_id bigint primary key references public.mo_products(id) on delete cascade,
  hpp numeric(16,2) check (hpp >= 0), supplier_id bigint references public.mo_suppliers(id), internal_note text not null default '');
create table public.mo_variants(id bigint generated always as identity primary key, product_id bigint not null references public.mo_products(id) on delete cascade,
  name text not null check (btrim(name)<>''), sell_price numeric(16,2) check (sell_price >= 0));
create table public.mo_specs(id bigint generated always as identity primary key, product_id bigint not null references public.mo_products(id) on delete cascade,
  label text not null check (btrim(label)<>''), value text not null default '', unit text not null default '', sort int not null default 0);
create table public.mo_masters(id bigint generated always as identity primary key, product_id bigint not null references public.mo_products(id) on delete cascade,
  file_name text not null, storage_path text not null unique, version text not null check (btrim(version)<>''), sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'), uploaded_at timestamptz not null default now(), unique(id,product_id));
-- Parameter konfigurasi wajib menunjuk master resmi milik produk yang sama (tidak ada dropdown karangan).
create table public.mo_parameters(id bigint generated always as identity primary key, product_id bigint not null references public.mo_products(id) on delete cascade,
  master_id bigint not null, source_ref text not null check (btrim(source_ref)<>''), label text not null check (btrim(label)<>''),
  input_type text not null check (input_type in ('number','text','select')), options text not null default '', unit text not null default '',
  foreign key (master_id,product_id) references public.mo_masters(id,product_id) on delete cascade);
create table public.mo_media(id bigint generated always as identity primary key, product_id bigint not null references public.mo_products(id) on delete cascade,
  kind text not null check (kind in ('image','video')), storage_path text unique, url text check (url ~ '^https://'),
  caption text not null default '', sort int not null default 0, is_public boolean not null default false,
  check ((kind='image' and storage_path is not null and url is null) or (kind='video' and (storage_path is not null) <> (url is not null))));
create table public.mo_licenses(id bigint generated always as identity primary key, product_id bigint not null references public.mo_products(id) on delete cascade,
  name text not null check (btrim(name)<>''), terms text not null default '');
create table public.mo_sponsors(id bigint generated always as identity primary key, name text not null check (btrim(name)<>''), category text not null default '',
  tier text not null check (tier in ('Diamond Sponsor','Platinum Sponsor','Gold Sponsor','Silver Sponsor','Bronze Sponsor','Official Partner','Supporter')),
  website text check (website ~ '^https://'), logo_path text unique, start_date date, end_date date,
  status text not null default 'draft' check (status in ('draft','published','inactive')), sort int not null default 0,
  check (end_date is null or start_date is null or end_date >= start_date));
create table public.mo_audit(id bigint generated always as identity primary key, at timestamptz not null default now(), actor uuid, table_name text not null, row_ref text, action text not null, old_data jsonb, new_data jsonb);

-- Alur status: Draft → Development → Review → Approved → Published → Archived (boleh mundur satu langkah untuk perbaikan).
create function public.mo_product_guard() returns trigger language plpgsql set search_path='' as $$
declare ok boolean;
begin
  if tg_op='INSERT' then
    if new.status <> 'draft' then raise exception 'Produk baru harus berstatus draft'; end if;
    new.published_at := null; return new;
  end if;
  new.updated_at := now();
  if new.status is distinct from old.status then
    ok := new.status='archived'
      or (old.status,new.status) in (('draft','development'),('development','review'),('review','approved'),('approved','published'),
          ('development','draft'),('review','development'),('approved','review'),('published','approved'),('archived','draft'));
    if not ok then raise exception 'Perubahan status % ke % tidak diizinkan', old.status, new.status; end if;
    if new.status='published' then new.published_at := now(); end if;
  end if;
  return new;
end $$;
create trigger mo_products_guard before insert or update on public.mo_products for each row execute function public.mo_product_guard();

create function public.mo_write_audit() returns trigger language plpgsql security definer set search_path='' as $$
declare o jsonb; n jsonb;
begin
  if tg_op<>'INSERT' then o := to_jsonb(old); end if;
  if tg_op<>'DELETE' then n := to_jsonb(new); end if;
  insert into public.mo_audit(actor,table_name,row_ref,action,old_data,new_data)
  values (auth.uid(), tg_table_name, coalesce(n,o)->>(case when tg_table_name in ('mo_product_private') then 'product_id' when tg_table_name='mo_owners' then 'user_id' else 'id' end), tg_op, o, n);
  return coalesce(new,old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['mo_owners','mo_divisions','mo_categories','mo_suppliers','mo_products','mo_product_private','mo_variants','mo_specs','mo_masters','mo_parameters','mo_media','mo_licenses','mo_sponsors','mo_audit'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    if t not in ('mo_owners','mo_audit') then
      execute format('grant select, insert, update, delete on public.%I to authenticated', t);
      execute format('create policy owner_all on public.%I for all to authenticated using (public.mo_is_owner()) with check (public.mo_is_owner())', t);
    else
      execute format('grant select on public.%I to authenticated', t);
      execute format('create policy owner_read on public.%I for select to authenticated using (public.mo_is_owner())', t);
    end if;
    if t <> 'mo_audit' then
      execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.mo_write_audit()', t||'_audit', t);
    end if;
  end loop;
end $$;
-- Produk tidak dihapus permanen: hanya diarsipkan.
revoke delete on public.mo_products from authenticated;

-- Satu-satunya jalur data untuk publik: kolom dipilih eksplisit (tanpa HPP, margin, supplier, master, parameter, lisensi).
create function public.mo_public_catalog(p_include_test boolean default false) returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'slug',p.slug,'name',p.name,'division',d.name,'summary',p.summary,'description',p.description,'price',p.sell_price,'price_note',p.price_note,'is_test',p.is_test,
    'specs',(select coalesce(jsonb_agg(jsonb_build_object('label',s.label,'value',s.value,'unit',s.unit) order by s.sort,s.id),'[]'::jsonb) from public.mo_specs s where s.product_id=p.id),
    'variants',(select coalesce(jsonb_agg(jsonb_build_object('name',v.name,'price',v.sell_price) order by v.id),'[]'::jsonb) from public.mo_variants v where v.product_id=p.id),
    'media',(select coalesce(jsonb_agg(jsonb_build_object('kind',m.kind,'path',m.storage_path,'url',m.url,'caption',m.caption) order by m.sort,m.id),'[]'::jsonb) from public.mo_media m where m.product_id=p.id and m.is_public)
  ) order by p.published_at desc),'[]'::jsonb)
  from public.mo_products p left join public.mo_divisions d on d.id=p.division_id
  where p.status='published' and (p_include_test or not p.is_test)
$$;
create function public.mo_public_sponsors() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('name',name,'tier',tier,'category',category,'website',website,'logo',logo_path) order by sort,id),'[]'::jsonb)
  from public.mo_sponsors where status='published' and (start_date is null or start_date<=current_date) and (end_date is null or end_date>=current_date)
$$;
create function public.mo_media_is_public(p_path text) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.mo_media m join public.mo_products p on p.id=m.product_id where m.storage_path=p_path and m.is_public and p.status='published')
      or exists(select 1 from public.mo_sponsors s where s.logo_path=p_path and s.status='published' and (s.start_date is null or s.start_date<=current_date) and (s.end_date is null or s.end_date>=current_date))
$$;
revoke all on function public.mo_is_owner(), public.mo_public_catalog(boolean), public.mo_public_sponsors(), public.mo_media_is_public(text), public.mo_write_audit(), public.mo_product_guard() from public, anon, authenticated;
grant execute on function public.mo_is_owner() to authenticated;
grant execute on function public.mo_public_catalog(boolean), public.mo_public_sponsors(), public.mo_media_is_public(text) to anon, authenticated;

-- Registry resmi 19 divisi layanan + Bookstore (tambahan keputusan Founder).
insert into public.mo_divisions(code,name,sort)
select 'DIV'||lpad(i::text,2,'0'), n, i from unnest(array['IBO Master System','Consultant','Contractor','Finance','Project Management','Administration','Inventory','Manufacturing','Architecture & Design','CAD Engineering','Civil Engineering','Mechanical & Electrical','MODULVA','Steel Fabrication','Workshop','Bridge & Infrastructure','Rental','Construction Material','Outsiders'' Market']) with ordinality as x(n,i);
insert into public.mo_divisions(code,name,kind,sort) values ('BOOKSTORE','NUTAIRSA Bookstore','tambahan',20);
commit;
