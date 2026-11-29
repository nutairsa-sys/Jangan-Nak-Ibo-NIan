-- NUTAIRSA WO-004 · Layanan konsumen. Menambah objek cs_/mo_ dan kolom pada tabel mo_. Tabel lama (jni/toko) tidak disentuh.
begin;
-- ── Kelengkapan produk ──
alter table public.mo_products
  add column benefits text not null default '', add column drawbacks text not null default '', add column usage_terms text not null default '',
  add column limitations text not null default '', add column extra_costs text not null default '',
  add column availability text not null default 'coming_soon' check (availability in ('coming_soon','tersedia','pre_order','tidak_tersedia')),
  add column revision int not null default 1;
alter table public.mo_media add column nature text check (nature in ('foto_nyata','render_konsep','simulasi','dokumen'));
alter table public.mo_media drop constraint mo_media_kind_check, drop constraint mo_media_check;
alter table public.mo_media add constraint mo_media_kind_check check (kind in ('image','video','document')),
  add constraint mo_media_check check ((kind in ('image','document') and storage_path is not null and url is null) or (kind='video' and (storage_path is not null) <> (url is not null)));
update storage.buckets set allowed_mime_types = array['image/png','image/jpeg','image/webp','video/mp4','video/webm','application/pdf'] where id='mo-media';
alter table public.mo_parameters add column min_value numeric, add column max_value numeric, add column is_required boolean not null default true,
  add column depends_on bigint references public.mo_parameters(id) on delete restrict, add column depends_value text not null default '', add column sort int not null default 0,
  add constraint mo_parameters_range check (min_value is null or max_value is null or min_value <= max_value);
create function public.mo_parameter_guard() returns trigger language plpgsql set search_path='' as $$
begin
  if new.depends_on is not null and not exists(select 1 from public.mo_parameters p where p.id=new.depends_on and p.product_id=new.product_id and p.master_id=new.master_id and p.depends_on is null and p.id is distinct from new.id)
  then raise exception 'Parameter induk harus dari produk dan master yang sama, dan tidak bergantung pada parameter lain'; end if;
  if new.input_type='select' and btrim(new.options)='' then raise exception 'Dropdown wajib memiliki opsi dari master'; end if;
  return new;
end $$;
create trigger mo_parameters_guard before insert or update on public.mo_parameters for each row execute function public.mo_parameter_guard();
-- Versi produk: naik setiap informasi yang memengaruhi penawaran berubah.
create function public.mo_product_revision() returns trigger language plpgsql set search_path='' as $$
begin
  if row(new.name,new.summary,new.description,new.sell_price,new.price_note,new.benefits,new.drawbacks,new.usage_terms,new.limitations,new.extra_costs,new.availability)
     is distinct from row(old.name,old.summary,old.description,old.sell_price,old.price_note,old.benefits,old.drawbacks,old.usage_terms,old.limitations,old.extra_costs,old.availability)
  then new.revision := old.revision + 1; end if;
  return new;
end $$;
create trigger mo_products_revision before update on public.mo_products for each row execute function public.mo_product_revision();
create function public.mo_child_revision() returns trigger language plpgsql security definer set search_path='' as $$
begin update public.mo_products set revision = revision+1 where id = case when tg_op='DELETE' then old.product_id else new.product_id end; return null; end $$;
create trigger mo_specs_rev after insert or update or delete on public.mo_specs for each row execute function public.mo_child_revision();
create trigger mo_variants_rev after insert or update or delete on public.mo_variants for each row execute function public.mo_child_revision();
create trigger mo_parameters_rev after insert or update or delete on public.mo_parameters for each row execute function public.mo_child_revision();

-- ── Bookstore ──
create table public.mo_authors(id bigint generated always as identity primary key, name text not null check (btrim(name)<>''), contact text not null default '');
create table public.mo_publishers(id bigint generated always as identity primary key, name text not null check (btrim(name)<>''), contact text not null default '');
create table public.mo_books(product_id bigint primary key references public.mo_products(id) on delete cascade, author_id bigint not null references public.mo_authors(id),
  publisher_id bigint references public.mo_publishers(id), isbn text not null default '', distribution_rights text not null default '',
  owner_share numeric not null default 95 check (owner_share=95), platform_share numeric not null default 5 check (platform_share=5));

-- ── Akun konsumen (pendaftaran internal: hanya akun yang ditetapkan Owner) ──
create table public.cs_members(user_id uuid primary key references auth.users(id) on delete cascade, active boolean not null default true, created_at timestamptz not null default now());
create function public.cs_is_member() returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.cs_members m join auth.users u on u.id=m.user_id where m.user_id=auth.uid() and m.active and u.email_confirmed_at is not null) $$;
create function public.cs_register_member(p_email text, p_active boolean default true) returns void language plpgsql security definer set search_path='' as $$
declare u uuid;
begin
  if not public.mo_is_owner() then raise exception 'Khusus Owner' using errcode='42501'; end if;
  select id into u from auth.users where lower(email)=lower(btrim(p_email));
  if u is null then raise exception 'Akun dengan email itu belum ada di Authentication'; end if;
  insert into public.cs_members(user_id,active) values(u,p_active) on conflict (user_id) do update set active=excluded.active;
end $$;
create table public.cs_profiles(user_id uuid primary key default auth.uid() references public.cs_members(user_id) on delete cascade,
  full_name text not null default '' check (length(full_name)<=120), phone text not null default '' check (length(phone)<=40), city text not null default '' check (length(city)<=80),
  salutation text check (salutation in ('Tuan','Nona')), language text not null default 'id' check (language in ('id','en')),
  allow_contact boolean not null default false, save_history boolean not null default false);
create function public.cs_member_list() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not public.mo_is_owner() then raise exception 'Khusus Owner' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('user_id',m.user_id,'email',u.email,'active',m.active,'confirmed',u.email_confirmed_at is not null,'name',p.full_name,'allow_contact',coalesce(p.allow_contact,false)) order by m.created_at),'[]'::jsonb)
    from public.cs_members m join auth.users u on u.id=m.user_id left join public.cs_profiles p on p.user_id=m.user_id);
end $$;
create table public.cs_activity(id bigint generated always as identity primary key, user_id uuid not null references public.cs_members(user_id) on delete cascade, at timestamptz not null default now(), action text not null);
create table public.cs_consultations(id bigint generated always as identity primary key, user_id uuid not null default auth.uid() references public.cs_members(user_id) on delete cascade,
  at timestamptz not null default now(), store text not null check (length(store)<=120), question text not null check (length(question)<=1000), answer text not null check (length(answer)<=4000));

-- ── Konfigurator ──
create table public.cs_configurations(id bigint generated always as identity primary key, user_id uuid not null references public.cs_members(user_id) on delete cascade,
  product_id bigint not null references public.mo_products(id), product_revision int not null, master_id bigint not null, master_version text not null,
  name text not null check (btrim(name)<>'' and length(name)<=120), choices jsonb not null, created_at timestamptz not null default now());
create function public.cs_public_parameters(p_slug text) returns jsonb language sql stable security definer set search_path='' as $$
  with p as (select id from public.mo_products where slug=p_slug and status='published'),
  m as (select max(x.master_id) id from public.mo_parameters x join p on p.id=x.product_id)
  select jsonb_build_object('master_version',(select k.version from public.mo_masters k join m on k.id=m.id),
    'parameters',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'label',x.label,'type',x.input_type,'options',x.options,'unit',x.unit,'min',x.min_value,'max',x.max_value,'required',x.is_required,'depends_on',x.depends_on,'depends_value',x.depends_value) order by x.sort,x.id)
      from public.mo_parameters x join p on p.id=x.product_id join m on m.id=x.master_id),'[]'::jsonb))
$$;
create function public.cs_save_configuration(p_slug text, p_name text, p_values jsonb) returns bigint language plpgsql security definer set search_path='' as $$
declare pr record; mid bigint; ver text; x record; v text; active boolean; picked jsonb := '[]'; used int := 0; n bigint;
begin
  if not public.cs_is_member() then raise exception 'Masuk dengan akun konsumen' using errcode='42501'; end if;
  select id,revision into pr from public.mo_products where slug=p_slug and status='published';
  if pr.id is null then raise exception 'Produk tidak tersedia'; end if;
  select max(master_id) into mid from public.mo_parameters where product_id=pr.id;
  if mid is null then raise exception 'Konfigurator produk ini belum tersedia'; end if;
  if jsonb_typeof(p_values) is distinct from 'object' then raise exception 'Nilai konfigurasi tidak valid'; end if;
  select version into ver from public.mo_masters where id=mid;
  for x in select * from public.mo_parameters where product_id=pr.id and master_id=mid order by sort,id loop
    v := nullif(btrim(coalesce(p_values->>x.id::text,'')),'');
    active := x.depends_on is null or btrim(coalesce(p_values->>x.depends_on::text,'')) = x.depends_value;
    if p_values ? x.id::text then used := used+1; end if;
    if not active then
      if v is not null then raise exception 'Parameter "%" tidak berlaku untuk pilihan ini', x.label; end if; continue; end if;
    if v is null then
      if x.is_required then raise exception 'Parameter "%" wajib diisi', x.label; end if; continue; end if;
    if length(v)>200 then raise exception 'Isian "%" terlalu panjang', x.label; end if;
    if x.input_type='number' then
      if v !~ '^-?[0-9]{1,12}(\.[0-9]{1,6})?$' then raise exception '"%" harus berupa angka', x.label; end if;
      if v::numeric < x.min_value or v::numeric > x.max_value then raise exception '"%" di luar batas master', x.label; end if;
    elsif x.input_type='select' then
      if not exists(select 1 from unnest(string_to_array(x.options,';')) o where btrim(o)=v) then raise exception 'Pilihan "%" tidak ada pada master', x.label; end if;
    end if;
    picked := picked || jsonb_build_object('id',x.id,'label',x.label,'value',v,'unit',x.unit);
  end loop;
  if used <> (select count(*) from jsonb_object_keys(p_values)) then raise exception 'Ada parameter yang tidak dikenal'; end if;
  if jsonb_array_length(picked)=0 then raise exception 'Belum ada pilihan yang diisi'; end if;
  insert into public.cs_configurations(user_id,product_id,product_revision,master_id,master_version,name,choices) values(auth.uid(),pr.id,pr.revision,mid,ver,p_name,picked) returning id into n;
  return n;
end $$;
-- Hasil perhitungan privat: hanya terbaca bila Owner memberi hak akses. Mesin hitung belum ada.
create table public.cs_results(configuration_id bigint primary key references public.cs_configurations(id) on delete cascade, detail jsonb not null, created_at timestamptz not null default now());
create table public.cs_entitlements(configuration_id bigint primary key references public.cs_configurations(id) on delete cascade, granted_at timestamptz not null default now());
create function public.cs_may_read_result(p_configuration bigint) returns boolean language sql stable security definer set search_path='' as
$$ select public.cs_is_member() and exists(select 1 from public.cs_entitlements e join public.cs_configurations c on c.id=e.configuration_id where e.configuration_id=p_configuration and c.user_id=auth.uid()) $$;

-- ── Keranjang & wishlist ──
create table public.cs_items(id bigint generated always as identity primary key, user_id uuid not null references public.cs_members(user_id) on delete cascade,
  list text not null check (list in ('keranjang','wishlist')), kind text not null check (kind in ('digital','fisik','konfigurasi','engineering','sewa','buku','penawaran')),
  product_id bigint references public.mo_products(id), variant_id bigint, configuration_id bigint references public.cs_configurations(id) on delete cascade,
  title text not null, note text not null default '' check (length(note)<=1000), qty int not null default 1 check (qty between 1 and 999),
  snapshot jsonb not null default '{}', created_at timestamptz not null default now());
create function public.cs_current_snapshot(p_product bigint, p_variant bigint) returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('name',p.name||coalesce(' — '||v.name,''),'price',case when p_variant is null then p.sell_price else coalesce(v.sell_price,p.sell_price) end,'revision',p.revision)
  from public.mo_products p left join public.mo_variants v on v.id=p_variant and v.product_id=p.id where p.id=p_product and (p_variant is null or v.id is not null)
$$;
create function public.cs_add_item(p_kind text, p_list text default 'keranjang', p_slug text default null, p_variant bigint default null, p_configuration bigint default null, p_title text default null, p_note text default '', p_qty int default 1) returns bigint language plpgsql security definer set search_path='' as $$
declare pr record; cf record; snap jsonb := '{}'; t text := btrim(coalesce(p_title,'')); n bigint; pid bigint;
begin
  if not public.cs_is_member() then raise exception 'Masuk dengan akun konsumen' using errcode='42501'; end if;
  if p_configuration is not null then
    select * into cf from public.cs_configurations where id=p_configuration and user_id=auth.uid();
    if cf.id is null then raise exception 'Konfigurasi tidak ditemukan' using errcode='42501'; end if;
    select slug into p_slug from public.mo_products where id=cf.product_id;
  end if;
  if p_slug is not null then
    select id,availability into pr from public.mo_products where slug=p_slug and status='published';
    if pr.id is null then raise exception 'Produk tidak tersedia'; end if;
    if p_list='keranjang' and pr.availability in ('coming_soon','tidak_tersedia') then raise exception 'Produk belum tersedia; simpan ke wishlist'; end if;
    pid := pr.id; snap := public.cs_current_snapshot(pid,p_variant);
    if snap is null then raise exception 'Variasi tidak ditemukan'; end if;
    if p_configuration is not null then snap := snap || jsonb_build_object('master_version',cf.master_version,'choices',cf.choices,'revision',cf.product_revision); t := cf.name; else t := snap->>'name'; end if;
  else
    if p_kind not in ('engineering','sewa','penawaran') then raise exception 'Jenis ini memerlukan produk'; end if;
    if length(t) not between 3 and 200 then raise exception 'Isi judul kebutuhan (3-200 karakter)'; end if;
  end if;
  if (p_kind='konfigurasi') <> (p_configuration is not null) then raise exception 'Jenis konfigurasi tidak sesuai'; end if;
  insert into public.cs_items(user_id,list,kind,product_id,variant_id,configuration_id,title,note,qty,snapshot) values(auth.uid(),p_list,p_kind,pid,p_variant,p_configuration,t,coalesce(p_note,''),p_qty,snap) returning id into n;
  return n;
end $$;
create function public.cs_item_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.list='keranjang' and old.list<>'keranjang' and new.product_id is not null and not exists(select 1 from public.mo_products where id=new.product_id and status='published' and availability in ('tersedia','pre_order'))
  then raise exception 'Produk belum tersedia'; end if;
  return new;
end $$;
create trigger cs_items_guard before update on public.cs_items for each row execute function public.cs_item_guard();
create function public.cs_my_items() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(i) - 'user_id' || jsonb_build_object(
      'available', i.product_id is null or coalesce(p.status='published',false),
      'current', case when p.status='published' then public.cs_current_snapshot(i.product_id,i.variant_id) end,
      'stale', i.product_id is not null and (p.status<>'published' or p.revision <> (i.snapshot->>'revision')::int)) order by i.id desc),'[]'::jsonb)
  from public.cs_items i left join public.mo_products p on p.id=i.product_id where i.user_id=auth.uid() and public.cs_is_member()
$$;

-- ── Penawaran ──
create table public.cs_offers(id bigint generated always as identity primary key, user_id uuid not null references public.cs_members(user_id) on delete cascade,
  item_id bigint references public.cs_items(id) on delete set null, title text not null, snapshot jsonb not null, qty int not null,
  proposed_price numeric(16,2) check (proposed_price>=0), message text not null default '' check (length(message)<=2000),
  status text not null default 'submitted' check (status in ('submitted','under_review','counter_offer','accepted','rejected','expired')),
  counter_price numeric(16,2) check (counter_price>=0), owner_note text not null default '', valid_until date, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create function public.cs_submit_offer(p_item bigint, p_price numeric default null, p_message text default '') returns bigint language plpgsql security definer set search_path='' as $$
declare i record; n bigint;
begin
  if not public.cs_is_member() then raise exception 'Masuk dengan akun konsumen' using errcode='42501'; end if;
  select * into i from public.cs_items where id=p_item and user_id=auth.uid();
  if i.id is null then raise exception 'Item tidak ditemukan' using errcode='42501'; end if;
  if i.product_id is not null and not exists(select 1 from public.mo_products p where p.id=i.product_id and p.status='published' and p.revision=(i.snapshot->>'revision')::int)
  then raise exception 'Produk sudah berubah. Hapus lalu tambahkan lagi item ini sebelum mengajukan penawaran'; end if;
  if exists(select 1 from public.cs_offers where item_id=p_item and status in ('submitted','under_review','counter_offer')) then raise exception 'Penawaran untuk item ini masih berjalan'; end if;
  insert into public.cs_offers(user_id,item_id,title,snapshot,qty,proposed_price,message) values(auth.uid(),i.id,i.title,i.snapshot,i.qty,p_price,coalesce(p_message,'')) returning id into n;
  return n;
end $$;
create function public.cs_offer_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
  -- Item keranjang dihapus: tautan dilepas, isi penawaran tetap.
  if new.item_id is null and old.item_id is not null and to_jsonb(new)-'item_id' = to_jsonb(old)-'item_id' then return new; end if;
  new.updated_at := now();
  if public.mo_is_owner() and new.status is not distinct from old.status then
    if old.status in ('counter_offer','accepted','rejected','expired') then raise exception 'Penawaran pada status ini tidak dapat diubah'; end if;
    return new; end if;
  if public.mo_is_owner() then
    if (old.status,new.status) not in (('submitted','under_review'),('submitted','rejected'),('submitted','expired'),('under_review','counter_offer'),('under_review','accepted'),('under_review','rejected'),('under_review','expired'),('counter_offer','rejected'),('counter_offer','expired'))
    then raise exception 'Perubahan status penawaran tidak diizinkan'; end if;
    if new.status='counter_offer' and new.counter_price is null then raise exception 'Isi harga balasan'; end if;
  elsif old.status<>'counter_offer' or new.status not in ('accepted','rejected') then raise exception 'Perubahan tidak diizinkan' using errcode='42501';
  end if;
  return new;
end $$;
create trigger cs_offers_guard before update on public.cs_offers for each row execute function public.cs_offer_guard();
create function public.cs_respond_offer(p_id bigint, p_accept boolean) returns void language plpgsql security definer set search_path='' as $$
begin
  if not public.cs_is_member() then raise exception 'Masuk dengan akun konsumen' using errcode='42501'; end if;
  if exists(select 1 from public.cs_offers where id=p_id and user_id=auth.uid() and valid_until < current_date) then raise exception 'Penawaran sudah kedaluwarsa'; end if;
  update public.cs_offers set status = case when p_accept then 'accepted' else 'rejected' end where id=p_id and user_id=auth.uid() and status='counter_offer';
  if not found then raise exception 'Tidak ada harga balasan yang menunggu jawaban'; end if;
end $$;

-- ── Layanan khusus ──
create table public.cs_requests(id bigint generated always as identity primary key, user_id uuid not null references public.cs_members(user_id) on delete cascade,
  need text not null check (length(btrim(need)) between 5 and 2000), scope text not null default '' check (length(scope)<=4000), budget numeric(16,2) check (budget>=0),
  history jsonb not null default '[]', status text not null default 'diterima' check (status in ('diterima','ditinjau','penawaran','disetujui','ditolak','dikerjakan','selesai')),
  handler text not null default '' check (handler in ('','Rania','Claudia','Sonia','Olive','Tera','Astrid')),
  quote_scope text not null default '', quote_price numeric(16,2) check (quote_price>=0), approved_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create function public.cs_create_request(p_need text, p_scope text default '', p_budget numeric default null, p_with_history boolean default false) returns bigint language plpgsql security definer set search_path='' as $$
declare n bigint; h jsonb := '[]';
begin
  if not public.cs_is_member() then raise exception 'Masuk dengan akun konsumen' using errcode='42501'; end if;
  if p_with_history then select coalesce(jsonb_agg(jsonb_build_object('at',at,'store',store,'question',question,'answer',answer) order by id),'[]') into h
    from (select * from public.cs_consultations where user_id=auth.uid() order by id desc limit 10) c; end if;
  insert into public.cs_requests(user_id,need,scope,budget,history) values(auth.uid(),p_need,coalesce(p_scope,''),p_budget,h) returning id into n;
  return n;
end $$;
create function public.cs_request_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
  new.updated_at := now();
  if old.status in ('disetujui','dikerjakan','selesai') and (new.quote_price,new.quote_scope) is distinct from (old.quote_price,old.quote_scope) then raise exception 'Lingkup dan biaya yang sudah disetujui tidak dapat diubah'; end if;
  if public.mo_is_owner() then
    if old.status='penawaran' and new.status='penawaran' and (new.quote_price,new.quote_scope) is distinct from (old.quote_price,old.quote_scope) then raise exception 'Kembalikan ke status ditinjau sebelum mengubah penawaran'; end if;
    if new.status is distinct from old.status and (old.status,new.status) not in (('diterima','ditinjau'),('diterima','ditolak'),('ditinjau','penawaran'),('ditinjau','ditolak'),('penawaran','ditinjau'),('penawaran','ditolak'),('disetujui','dikerjakan'),('disetujui','ditolak'),('dikerjakan','selesai'))
    then raise exception 'Perubahan status permintaan tidak diizinkan'; end if;
    if new.status='penawaran' and (new.quote_price is null or btrim(new.quote_scope)='') then raise exception 'Isi lingkup dan biaya penawaran'; end if;
    if new.approved_at is distinct from old.approved_at then raise exception 'Persetujuan hanya dari konsumen'; end if;
  elsif old.status<>'penawaran' or new.status not in ('disetujui','ditolak') then raise exception 'Perubahan tidak diizinkan' using errcode='42501';
  end if;
  return new;
end $$;
create trigger cs_requests_guard before update on public.cs_requests for each row execute function public.cs_request_guard();
-- p_price dan p_scope: yang dilihat konsumen, agar persetujuan tidak jatuh pada penawaran yang sudah diganti.
create function public.cs_approve_request(p_id bigint, p_accept boolean, p_price numeric, p_scope text) returns void language plpgsql security definer set search_path='' as $$
begin
  if not public.cs_is_member() then raise exception 'Masuk dengan akun konsumen' using errcode='42501'; end if;
  update public.cs_requests set status = case when p_accept then 'disetujui' else 'ditolak' end, approved_at = case when p_accept then now() end
    where id=p_id and user_id=auth.uid() and status='penawaran' and quote_price=p_price and quote_scope=p_scope;
  if not found then raise exception 'Penawaran tidak ditemukan atau sudah berubah. Muat ulang halaman'; end if;
end $$;
create table public.cs_request_files(id bigint generated always as identity primary key, request_id bigint not null references public.cs_requests(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.cs_members(user_id) on delete cascade, file_name text not null, storage_path text not null unique, at timestamptz not null default now());
create function public.cs_owns_request(p_id bigint) returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.cs_requests where id=p_id and user_id=auth.uid()) $$;

-- ── Aktivitas ──
create function public.cs_log() returns trigger language plpgsql security definer set search_path='' as $$
declare r jsonb := to_jsonb(case when tg_op='DELETE' then old else new end); label text;
begin
  label := case tg_table_name when 'cs_items' then 'item keranjang/wishlist' when 'cs_configurations' then 'konfigurasi' when 'cs_offers' then 'penawaran' else 'layanan khusus' end;
  -- Saat akun dihapus berantai, anggota sudah tidak ada: jangan catat.
  insert into public.cs_activity(user_id,action) select (r->>'user_id')::uuid,
    label||' #'||(r->>'id')||' · '||case tg_op when 'INSERT' then 'dibuat' when 'DELETE' then 'dihapus' else 'diperbarui' end||coalesce(' · '||(r->>'status'),'')
    where exists(select 1 from public.cs_members where user_id=(r->>'user_id')::uuid);
  return null;
end $$;
create trigger cs_items_log after insert or update or delete on public.cs_items for each row execute function public.cs_log();
create trigger cs_configurations_log after insert or delete on public.cs_configurations for each row execute function public.cs_log();
create trigger cs_offers_log after insert or update on public.cs_offers for each row execute function public.cs_log();
create trigger cs_requests_log after insert or update on public.cs_requests for each row execute function public.cs_log();
create function public.cs_my_data() returns jsonb language sql stable security definer set search_path='' as $$
  select case when public.cs_is_member() then jsonb_build_object(
    'profile',(select to_jsonb(x) from public.cs_profiles x where user_id=auth.uid()),
    'items',public.cs_my_items(),
    'configurations',(select coalesce(jsonb_agg(to_jsonb(x)-'user_id'-'master_id'),'[]') from public.cs_configurations x where user_id=auth.uid()),
    'offers',(select coalesce(jsonb_agg(to_jsonb(x)-'user_id'),'[]') from public.cs_offers x where user_id=auth.uid()),
    'requests',(select coalesce(jsonb_agg(to_jsonb(x)-'user_id'),'[]') from public.cs_requests x where user_id=auth.uid()),
    'consultations',(select coalesce(jsonb_agg(to_jsonb(x)-'user_id'),'[]') from public.cs_consultations x where user_id=auth.uid())) end
$$;
-- Nama produk pada konfigurasi milik sendiri.
create function public.cs_my_configurations() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'product',p.name,'slug',p.slug,'master_version',c.master_version,'choices',c.choices,'created_at',c.created_at,
    'stale',p.status<>'published' or p.revision<>c.product_revision,'unlocked',public.cs_may_read_result(c.id)) order by c.id desc),'[]'::jsonb)
  from public.cs_configurations c join public.mo_products p on p.id=c.product_id where c.user_id=auth.uid() and public.cs_is_member()
$$;

create function public.cs_note_session(p_action text) returns void language plpgsql security definer set search_path='' as $$
begin
  if p_action not in ('masuk','keluar','keluar dari semua perangkat','kata sandi diganti') or not public.cs_is_member() then return; end if;
  insert into public.cs_activity(user_id,action) values(auth.uid(),p_action);
end $$;

-- ── Katalog publik (diperluas) ──
create or replace function public.mo_public_catalog(p_include_test boolean default false) returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'slug',p.slug,'code',p.code,'name',p.name,'division',d.name,'category',c.name,'summary',p.summary,'description',p.description,'price',p.sell_price,'price_note',p.price_note,'is_test',p.is_test,
    'benefits',p.benefits,'drawbacks',p.drawbacks,'usage_terms',p.usage_terms,'limitations',p.limitations,'extra_costs',p.extra_costs,'availability',p.availability,'revision',p.revision,
    'configurable',exists(select 1 from public.mo_parameters x where x.product_id=p.id),
    'book',(select jsonb_build_object('author',a.name,'publisher',u.name,'isbn',b.isbn) from public.mo_books b join public.mo_authors a on a.id=b.author_id left join public.mo_publishers u on u.id=b.publisher_id where b.product_id=p.id),
    'specs',(select coalesce(jsonb_agg(jsonb_build_object('label',s.label,'value',s.value,'unit',s.unit) order by s.sort,s.id),'[]'::jsonb) from public.mo_specs s where s.product_id=p.id),
    'variants',(select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'name',v.name,'price',v.sell_price) order by v.id),'[]'::jsonb) from public.mo_variants v where v.product_id=p.id),
    'media',(select coalesce(jsonb_agg(jsonb_build_object('kind',m.kind,'nature',m.nature,'path',m.storage_path,'url',m.url,'caption',m.caption) order by m.sort,m.id),'[]'::jsonb) from public.mo_media m where m.product_id=p.id and m.is_public)
  ) order by p.published_at desc),'[]'::jsonb)
  from public.mo_products p left join public.mo_divisions d on d.id=p.division_id left join public.mo_categories c on c.id=p.category_id
  where p.status='published' and (p_include_test or not p.is_test)
$$;

create or replace function public.mo_write_audit() returns trigger language plpgsql security definer set search_path='' as $$
declare o jsonb; n jsonb; r jsonb;
begin
  if tg_op<>'INSERT' then o := to_jsonb(old); end if;
  if tg_op<>'DELETE' then n := to_jsonb(new); end if;
  r := coalesce(n,o);
  insert into public.mo_audit(actor,table_name,row_ref,action,old_data,new_data) values (auth.uid(), tg_table_name, coalesce(r->>'id',r->>'product_id',r->>'configuration_id',r->>'user_id'), tg_op, o, n);
  return coalesce(new,old);
end $$;

-- ── Hak akses ──
alter table public.mo_authors enable row level security;
alter table public.mo_publishers enable row level security;
alter table public.mo_books enable row level security;
alter table public.cs_members enable row level security;
alter table public.cs_profiles enable row level security;
alter table public.cs_activity enable row level security;
alter table public.cs_consultations enable row level security;
alter table public.cs_configurations enable row level security;
alter table public.cs_results enable row level security;
alter table public.cs_entitlements enable row level security;
alter table public.cs_items enable row level security;
alter table public.cs_offers enable row level security;
alter table public.cs_requests enable row level security;
alter table public.cs_request_files enable row level security;
revoke all on public.mo_authors, public.mo_publishers, public.mo_books, public.cs_members, public.cs_profiles, public.cs_activity, public.cs_consultations, public.cs_configurations, public.cs_results, public.cs_entitlements, public.cs_items, public.cs_offers, public.cs_requests, public.cs_request_files from public, anon, authenticated;
grant select, insert, update, delete on public.mo_authors, public.mo_publishers, public.mo_books, public.cs_results, public.cs_entitlements to authenticated;
create policy owner_all on public.mo_authors for all to authenticated using (public.mo_is_owner()) with check (public.mo_is_owner());
create policy owner_all on public.mo_publishers for all to authenticated using (public.mo_is_owner()) with check (public.mo_is_owner());
create policy owner_all on public.mo_books for all to authenticated using (public.mo_is_owner()) with check (public.mo_is_owner());
create policy owner_all on public.cs_results for all to authenticated using (public.mo_is_owner()) with check (public.mo_is_owner());
create policy entitled_read on public.cs_results for select to authenticated using (public.cs_may_read_result(configuration_id));
create policy owner_all on public.cs_entitlements for all to authenticated using (public.mo_is_owner()) with check (public.mo_is_owner());
grant select on public.cs_members to authenticated;
create policy read_members on public.cs_members for select to authenticated using (user_id=auth.uid() or public.mo_is_owner());
grant select, insert on public.cs_profiles to authenticated;
grant update (full_name,phone,city,salutation,language,allow_contact,save_history) on public.cs_profiles to authenticated;
grant update (user_id) on public.cs_profiles to authenticated; -- diperlukan upsert; with check menahan pemindahan
create policy own_select on public.cs_profiles for select to authenticated using ((user_id=auth.uid() and public.cs_is_member()) or public.mo_is_owner());
create policy own_insert on public.cs_profiles for insert to authenticated with check (user_id=auth.uid() and public.cs_is_member());
create policy own_update on public.cs_profiles for update to authenticated using (user_id=auth.uid() and public.cs_is_member()) with check (user_id=auth.uid());
grant select on public.cs_activity to authenticated;
create policy own_select on public.cs_activity for select to authenticated using ((user_id=auth.uid() and public.cs_is_member()) or public.mo_is_owner());
grant select, insert, delete on public.cs_consultations to authenticated;
create policy own_select on public.cs_consultations for select to authenticated using (user_id=auth.uid() and public.cs_is_member());
create policy own_insert on public.cs_consultations for insert to authenticated with check (user_id=auth.uid() and public.cs_is_member() and exists(select 1 from public.cs_profiles p where p.user_id=auth.uid() and p.save_history));
create policy own_delete on public.cs_consultations for delete to authenticated using (user_id=auth.uid());
grant select, delete on public.cs_configurations, public.cs_items to authenticated;
create policy own_select on public.cs_configurations for select to authenticated using ((user_id=auth.uid() and public.cs_is_member()) or public.mo_is_owner());
create policy own_delete on public.cs_configurations for delete to authenticated using (user_id=auth.uid() and public.cs_is_member());
grant update (list,qty,note) on public.cs_items to authenticated;
create policy own_select on public.cs_items for select to authenticated using ((user_id=auth.uid() and public.cs_is_member()) or public.mo_is_owner());
create policy own_update on public.cs_items for update to authenticated using (user_id=auth.uid() and public.cs_is_member()) with check (user_id=auth.uid());
create policy own_delete on public.cs_items for delete to authenticated using (user_id=auth.uid() and public.cs_is_member());
grant select on public.cs_offers, public.cs_requests to authenticated;
grant update (status,counter_price,owner_note,valid_until) on public.cs_offers to authenticated;
grant update (status,handler,quote_scope,quote_price) on public.cs_requests to authenticated;
create policy own_select on public.cs_offers for select to authenticated using ((user_id=auth.uid() and public.cs_is_member()) or public.mo_is_owner());
create policy owner_update on public.cs_offers for update to authenticated using (public.mo_is_owner()) with check (public.mo_is_owner());
create policy own_select on public.cs_requests for select to authenticated using ((user_id=auth.uid() and public.cs_is_member()) or public.mo_is_owner());
create policy owner_update on public.cs_requests for update to authenticated using (public.mo_is_owner()) with check (public.mo_is_owner());
grant select, insert on public.cs_request_files to authenticated;
create policy own_select on public.cs_request_files for select to authenticated using ((user_id=auth.uid() and public.cs_is_member()) or public.mo_is_owner());
create policy own_insert on public.cs_request_files for insert to authenticated with check (user_id=auth.uid() and public.cs_is_member() and public.cs_owns_request(request_id) and split_part(storage_path,'/',1)=auth.uid()::text);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('cs-docs','cs-docs',false,10485760,array['application/pdf','image/png','image/jpeg','application/zip']) on conflict (id) do nothing;
create policy cs_docs_insert on storage.objects for insert to authenticated with check (bucket_id='cs-docs' and split_part(name,'/',1)=auth.uid()::text and public.cs_is_member());
create policy cs_docs_read on storage.objects for select to authenticated using (bucket_id='cs-docs' and ((split_part(name,'/',1)=auth.uid()::text and public.cs_is_member()) or public.mo_is_owner()));

do $$
declare t text;
begin
  foreach t in array array['mo_authors','mo_publishers','mo_books','cs_members','cs_results','cs_entitlements','cs_offers','cs_requests'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.mo_write_audit()', t||'_audit', t);
  end loop;
end $$;

revoke all on function public.mo_parameter_guard(), public.mo_product_revision(), public.mo_child_revision(), public.cs_is_member(), public.cs_register_member(text,boolean), public.cs_member_list(),
  public.cs_public_parameters(text), public.cs_save_configuration(text,text,jsonb), public.cs_may_read_result(bigint), public.cs_current_snapshot(bigint,bigint),
  public.cs_add_item(text,text,text,bigint,bigint,text,text,int), public.cs_item_guard(), public.cs_my_items(), public.cs_submit_offer(bigint,numeric,text), public.cs_offer_guard(), public.cs_respond_offer(bigint,boolean),
  public.cs_create_request(text,text,numeric,boolean), public.cs_request_guard(), public.cs_approve_request(bigint,boolean,numeric,text), public.cs_owns_request(bigint), public.cs_log(), public.cs_my_data(), public.cs_my_configurations(), public.cs_note_session(text)
  from public, anon, authenticated;
grant execute on function public.cs_public_parameters(text) to anon, authenticated;
grant execute on function public.cs_is_member(), public.cs_register_member(text,boolean), public.cs_member_list(), public.cs_save_configuration(text,text,jsonb), public.cs_may_read_result(bigint),
  public.cs_add_item(text,text,text,bigint,bigint,text,text,int), public.cs_my_items(), public.cs_submit_offer(bigint,numeric,text), public.cs_respond_offer(bigint,boolean),
  public.cs_create_request(text,text,numeric,boolean), public.cs_approve_request(bigint,boolean,numeric,text), public.cs_owns_request(bigint), public.cs_my_data(), public.cs_my_configurations(), public.cs_note_session(text) to authenticated;
commit;
