\set ON_ERROR_STOP 1
\ir ../db/006_site_content.sql
insert into auth.users values ('00000000-0000-0000-0000-000000000001','owner@uji.test',now()),('00000000-0000-0000-0000-00000000000a','a@uji.test',now());
insert into public.mo_owners values ('00000000-0000-0000-0000-000000000001');
create table t_result(n serial, name text, ok boolean); grant all on t_result to anon, authenticated; grant all on sequence t_result_n_seq to anon, authenticated;
create function t(p_name text, p_sql text, p_expect text) returns void language plpgsql as $$
declare c bigint; got text; begin begin execute p_sql; get diagnostics c = row_count; got := c::text; exception when others then got := 'ditolak'; end;
  insert into t_result(name,ok) values (p_name, got=p_expect); end $$;
grant execute on function t(text,text,text) to anon, authenticated;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false) \g /dev/null
select t('owner simpan draf', $$insert into mo_site_content(key,value) values('about_vision','VISI DRAF')$$,'1');
select t('owner terbitkan', $$insert into mo_site_content(key,value,published) values('layanan_15','INFO UJI',true)$$,'1');
select t('kunci tak dikenal ditolak', $$insert into mo_site_content(key,value) values('lain','x')$$,'ditolak');
select t('layanan di luar toko ditolak', $$insert into mo_site_content(key,value) values('layanan_63','x')$$,'ditolak');
select t('tercatat di audit', $$select 1 from mo_audit where table_name='mo_site_content' limit 1$$,'1');
reset role; set role anon; select set_config('request.jwt.claim.sub','',false) \g /dev/null
select t('anon tidak baca tabel', $$select * from mo_site_content$$,'ditolak');
select t('anon hanya konten terbit', $$select 1 where mo_public_content()='{"layanan_15":"INFO UJI"}'::jsonb$$,'1');
reset role; set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false) \g /dev/null
select t('konsumen tidak lihat draf', $$select * from mo_site_content$$,'0');
select t('konsumen tidak bisa menulis', $$insert into mo_site_content(key,value,published) values('about_vision2','x',true)$$,'ditolak');
select t('konsumen tidak bisa mengubah', $$update mo_site_content set value='X'$$,'0');
reset role;
select case when ok then 'PASS ' else 'FAIL ' end||name from t_result order by n;
\ir ../db/903_rollback_006.sql
select case when to_regclass('public.mo_site_content') is null and to_regprocedure('public.mo_public_content()') is null then 'PASS ' else 'FAIL ' end||'rollback 006';
\ir ../db/006_site_content.sql
select 'PASS pasang ulang 006';
