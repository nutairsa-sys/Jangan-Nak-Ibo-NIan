-- Uji keamanan & aturan langsung di database (peran anon / authenticated asli).
\set ON_ERROR_STOP 1
insert into auth.users values ('00000000-0000-0000-0000-000000000001','owner@uji.test',now()),('00000000-0000-0000-0000-000000000002','lain@uji.test',now());
insert into public.mo_owners values ('00000000-0000-0000-0000-000000000001');
create table t_result(n serial, name text, ok boolean, info text); grant all on t_result to anon, authenticated; grant all on sequence t_result_n_seq to anon, authenticated;
-- expect(nama, sql, 'ditolak' | angka baris)
create function t(p_name text, p_sql text, p_expect text) returns void language plpgsql as $$
declare c bigint; got text; info text;
begin
  begin execute p_sql; get diagnostics c = row_count; got := c::text; exception when others then got := 'ditolak'; info := sqlerrm; end;
  insert into t_result(name,ok,info) values (p_name, got=p_expect, got||coalesce(' · '||info,''));
end $$;
grant execute on function t(text,text,text) to anon, authenticated;
-- Owner mengisi data uji
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select t('owner: tambah draft', $$insert into mo_products(slug,name,is_test,sell_price) values ('uji-a','UJI A',true,1000)$$,'1');
select t('owner: HPP', $$insert into mo_product_private(product_id,hpp) select id,600 from mo_products$$,'1');
select t('owner: media', $$insert into mo_media(product_id,kind,storage_path,is_public) select id,'image','produk/1/a.png',true from mo_products$$,'1');
select t('owner: file media', $$insert into storage.objects values ('mo-media','produk/1/a.png')$$,'1');
select t('owner: file master', $$insert into storage.objects values ('mo-masters','produk/1/m.xlsx')$$,'1');
select t('insert langsung published ditolak', $$insert into mo_products(slug,name,status) values ('x','x','published')$$,'ditolak');
select t('loncat draft->published ditolak', $$update mo_products set status='published'$$,'ditolak');
select t('hapus permanen produk ditolak', $$delete from mo_products$$,'ditolak');
select t('audit tidak bisa diubah', $$update mo_audit set action='x'$$,'ditolak');
select t('audit tidak bisa dihapus', $$delete from mo_audit$$,'ditolak');
select t('owner tidak bisa menambah owner via API', $$insert into mo_owners values ('00000000-0000-0000-0000-000000000002')$$,'ditolak');
select t('parameter tanpa master ditolak', $$insert into mo_parameters(product_id,master_id,source_ref,label,input_type) select id,999,'A1','x','text' from mo_products$$,'ditolak');
select t('video non-https ditolak', $$insert into mo_media(product_id,kind,url) select id,'video','javascript:alert(1)' from mo_products$$,'ditolak');
-- Anonim
reset role; set role anon; select set_config('request.jwt.claim.sub','',false);
select t('anon: '||x||' tidak terbaca', 'select * from public.'||x, 'ditolak') from unnest(array['mo_owners','mo_divisions','mo_categories','mo_suppliers','mo_products','mo_product_private','mo_variants','mo_specs','mo_masters','mo_parameters','mo_media','mo_licenses','mo_sponsors','mo_audit']) x;
select t('anon: tulis produk ditolak', $$insert into public.mo_products(slug,name) values ('h','h')$$,'ditolak');
select t('anon: is_owner ditolak', 'select public.mo_is_owner()','ditolak');
select t('anon: draft tidak di katalog', $$select 1 where jsonb_array_length(public.mo_public_catalog(true))>0$$,'0');
select t('anon: file media draft tersembunyi', $$select * from storage.objects$$,'0');
-- Login bukan owner
reset role; set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
select t('non-owner: '||x||' 0 baris', 'select * from public.'||x, '0') from unnest(array['mo_owners','mo_divisions','mo_categories','mo_suppliers','mo_products','mo_product_private','mo_variants','mo_specs','mo_masters','mo_parameters','mo_media','mo_licenses','mo_sponsors','mo_audit']) x;
select t('non-owner: tulis produk ditolak', $$insert into mo_products(slug,name) values ('h','h')$$,'ditolak');
select t('non-owner: ubah HPP 0 baris', 'update mo_product_private set hpp=0','0');
select t('non-owner: file tersembunyi', 'select * from storage.objects','0');
select t('non-owner: unggah ditolak', $$insert into storage.objects values ('mo-media','h.png')$$,'ditolak');
-- Owner menerbitkan bertahap
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select t('owner: ->'||s, format('update mo_products set status=%L',s),'1') from unnest(array['development','review','approved','published']) with ordinality u(s,i) order by i;
select t('owner: audit tercatat', $$select 1 from mo_audit where table_name='mo_products' and actor='00000000-0000-0000-0000-000000000001' limit 1$$,'1');
reset role; set role anon; select set_config('request.jwt.claim.sub','',false);
select t('anon: data uji tidak tampil default', $$select 1 where jsonb_array_length(public.mo_public_catalog())>0$$,'0');
select t('anon: published tampil (mode uji)', $$select 1 where jsonb_array_length(public.mo_public_catalog(true))=1$$,'1');
select t('anon: tanpa HPP/margin/supplier/master', $$select 1 where public.mo_public_catalog(true)::text ~* 'hpp|margin|supplier|master|internal|parameter'$$,'0');
select t('anon: hanya media published', 'select * from storage.objects','1');
select t('anon: unggah ditolak', $$insert into storage.objects values ('mo-media','h.png')$$,'ditolak');
select t('anon: hapus file 0 baris', 'delete from storage.objects','0');
reset role; set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select t('owner: archive', $$update mo_products set status='archived'$$,'1');
reset role; set role anon; select set_config('request.jwt.claim.sub','',false);
select t('anon: arsip hilang dari katalog', $$select 1 where jsonb_array_length(public.mo_public_catalog(true))>0$$,'0');
select t('anon: media arsip tersembunyi', 'select * from storage.objects','0');
reset role;
select case when ok then 'PASS' else 'FAIL' end, name, case when ok then '' else info end from t_result order by n;
select count(*) filter (where ok) as pass, count(*) filter (where not ok) as fail from t_result;
