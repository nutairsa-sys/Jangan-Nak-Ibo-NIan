-- WO-005: hak minimum & pembatasan laju. Jalankan pada basis data uji bersih (setup_db.sh).
\set ON_ERROR_STOP 1
-- Tiruan tabel warisan sebelum 005 dipasang.
create table public.orders(id serial primary key, customer_email text, created_at timestamptz not null default now());
create table public.order_items(id int); create table public.admin_audit_log(id int); create table public.user_roles(user_id uuid, role text);
create function public.jni_audit_row_change() returns trigger language plpgsql security definer set search_path='public' as $$ begin return new; end $$;
create trigger jni_orders_audit after update on public.orders for each row execute function public.jni_audit_row_change();
create temp table pre as select c.relname, r.rolname, has_table_privilege(r.rolname,c.oid,'SELECT') s, has_table_privilege(r.rolname,c.oid,'INSERT') i, has_table_privilege(r.rolname,c.oid,'UPDATE') u, has_table_privilege(r.rolname,c.oid,'DELETE') d
  from pg_class c, pg_roles r where c.relnamespace='public'::regnamespace and c.relkind='r' and r.rolname in ('anon','authenticated');
\ir ../db/005_security_hardening.sql
create temp table res(n serial, name text, ok boolean);
create function pg_temp.chk(p text, c boolean) returns void language sql as $$ insert into pg_temp.res(name,ok) values (p,coalesce(c,false)) $$;
select pg_temp.chk('legacy: '||r||' tanpa '||p||' pada '||t, not has_table_privilege(r,'public.'||t,p))
 from unnest(array['anon','authenticated']) r, unnest(array['TRUNCATE','REFERENCES','TRIGGER']) p, unnest(array['orders','order_items','products','admin_audit_log','user_roles']) t;
select pg_temp.chk('hak baca/tulis lama tidak berubah', not exists(select 1 from pre join pg_class c on c.relname=pre.relname and c.relnamespace='public'::regnamespace
  where has_table_privilege(pre.rolname,c.oid,'SELECT')<>s or has_table_privilege(pre.rolname,c.oid,'INSERT')<>i or has_table_privilege(pre.rolname,c.oid,'UPDATE')<>u or has_table_privilege(pre.rolname,c.oid,'DELETE')<>d));
create table public.tabel_baru_uji(id int);
select pg_temp.chk('tabel baru tanpa hak otomatis', not has_table_privilege('anon','public.tabel_baru_uji','SELECT,INSERT,TRUNCATE') and not has_table_privilege('authenticated','public.tabel_baru_uji','SELECT,INSERT,TRUNCATE'));
select pg_temp.chk('fungsi trigger audit tidak bisa dipanggil anon', not has_function_privilege('anon','public.jni_audit_row_change()','EXECUTE'));
select pg_temp.chk('tabel pencatat laju tertutup', not has_table_privilege('authenticated','public.cs_rate','SELECT,INSERT,UPDATE,DELETE'));
insert into orders(customer_email) values ('x@uji.test'); update orders set customer_email='x@uji.test';
select pg_temp.chk('trigger audit tetap berjalan', true);
-- pesanan: 5 per email per jam
insert into orders(customer_email) select 'x@uji.test' from generate_series(1,4);
do $$ begin insert into orders(customer_email) values ('x@uji.test'); perform pg_temp.chk('pesanan ke-6 email sama ditolak',false); exception when sqlstate 'PT429' then perform pg_temp.chk('pesanan ke-6 email sama ditolak',true); end $$;
insert into orders(customer_email) values ('y@uji.test'); select pg_temp.chk('email lain tetap bisa', true);
-- konsumen
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','a@uji.test',now()),('00000000-0000-0000-0000-00000000000b','b@uji.test',now());
insert into public.cs_members(user_id) values ('00000000-0000-0000-0000-00000000000a'),('00000000-0000-0000-0000-00000000000b');
insert into public.cs_profiles(user_id,save_history) values ('00000000-0000-0000-0000-00000000000a',true),('00000000-0000-0000-0000-00000000000b',true);
create function pg_temp.burst(p_uid text, p_sql text, p_n int) returns text language plpgsql as $$
declare ok int := 0; code text := ''; i int;
begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000'||p_uid,false);
  set local role authenticated;
  for i in 1..p_n loop begin execute p_sql; ok := ok+1; exception when others then code := sqlstate; end; end loop;
  reset role; return ok||':'||code;
end $$;
select pg_temp.chk('konsultasi: 30/menit lalu PT429', pg_temp.burst('a',$q$insert into public.cs_consultations(store,question,answer) values('Plaza','q','a')$q$,33)='30:PT429');
select pg_temp.chk('akun lain tidak ikut dibatasi', pg_temp.burst('b',$q$insert into public.cs_consultations(store,question,answer) values('Plaza','q','a')$q$,1)='1:');
update public.cs_rate set at = at - interval '2 minutes';
select pg_temp.chk('jendela waktu lewat: diizinkan lagi', pg_temp.burst('a',$q$insert into public.cs_consultations(store,question,answer) values('Plaza','q','a')$q$,1)='1:');
select pg_temp.chk('permintaan khusus: 5/jam', pg_temp.burst('a',$q$select public.cs_create_request('butuh bantuan uji')$q$,7)='5:PT429');
select pg_temp.chk('item: 60/jam', pg_temp.burst('a',$q$select public.cs_add_item('sewa','keranjang',null,null,null,'Sewa uji')$q$,62)='60:PT429');
select case when ok then 'PASS ' else 'FAIL ' end||name from res order by n;
-- pemulihan
\ir ../db/902_rollback_005.sql
select case when not exists(select 1 from pg_trigger where tgname like '%\_rate') and to_regclass('public.cs_rate') is null
  and has_table_privilege('anon','public.products','TRUNCATE') and has_table_privilege('authenticated','public.orders','TRUNCATE') then 'PASS ' else 'FAIL ' end||'rollback 005 memulihkan keadaan';
\ir ../db/005_security_hardening.sql
select 'PASS pasang ulang 005';
