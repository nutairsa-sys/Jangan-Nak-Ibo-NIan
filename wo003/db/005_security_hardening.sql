-- WO-005 SEC-002 & SEC-005: hak akses minimum dan pembatasan laju.
-- BELUM dipasang pada database bersama preview/production tanpa persetujuan Founder.
-- Pemulihan: 902_rollback_005.sql
begin;
-- 1. Tabel lama: cabut hak yang tidak dipakai aplikasi (RLS tidak melindungi TRUNCATE).
do $$ declare t text; p text := 'truncate, references, trigger'; begin
  if current_setting('server_version_num')::int >= 170000 then p := p || ', maintain'; end if;
  foreach t in array array['admin_audit_log','order_items','orders','products','user_roles'] loop
    if to_regclass('public.'||t) is not null then execute format('revoke %s on public.%I from anon, authenticated', p, t); end if;
  end loop;
  if to_regprocedure('public.jni_audit_row_change()') is not null then
    revoke execute on function public.jni_audit_row_change() from public, anon, authenticated; end if;
end $$;
-- Tabel baru tidak lagi otomatis memberi hak apa pun kepada anon/authenticated.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;

-- 2. Pembatasan laju per akun untuk formulir konsumen.
create table public.cs_rate(user_id uuid not null, bucket text not null, at timestamptz not null default clock_timestamp());
create index cs_rate_idx on public.cs_rate(user_id, bucket, at);
alter table public.cs_rate enable row level security;
revoke all on public.cs_rate from public, anon, authenticated;
create function public.cs_rate_limit() returns trigger language plpgsql security definer set search_path='' as $$
declare u uuid := auth.uid(); max_n int := tg_argv[0]::int; win interval := make_interval(secs => tg_argv[1]::int);
begin
  if u is null then return new; end if;
  perform pg_advisory_xact_lock(hashtext(u::text || tg_table_name));
  delete from public.cs_rate where user_id=u and bucket=tg_table_name and at < clock_timestamp() - win;
  if (select count(*) from public.cs_rate where user_id=u and bucket=tg_table_name) >= max_n then
    raise exception 'Terlalu banyak permintaan. Coba lagi beberapa saat.' using errcode='PT429';
  end if;
  insert into public.cs_rate(user_id,bucket) values(u,tg_table_name);
  return new;
end $$;
revoke all on function public.cs_rate_limit() from public, anon, authenticated;
create trigger cs_consultations_rate before insert on public.cs_consultations for each row execute function public.cs_rate_limit('30','60');
create trigger cs_items_rate before insert on public.cs_items for each row execute function public.cs_rate_limit('60','3600');
create trigger cs_configurations_rate before insert on public.cs_configurations for each row execute function public.cs_rate_limit('30','3600');
create trigger cs_offers_rate before insert on public.cs_offers for each row execute function public.cs_rate_limit('10','3600');
create trigger cs_requests_rate before insert on public.cs_requests for each row execute function public.cs_rate_limit('5','3600');
create trigger cs_request_files_rate before insert on public.cs_request_files for each row execute function public.cs_rate_limit('20','3600');

-- 3. Pesanan publik lama (jni_create_order dapat dipanggil tanpa login): batas per email dan total.
do $$ begin
  if to_regclass('public.orders') is not null then
    execute $f$
    create function public.jni_order_rate() returns trigger language plpgsql security definer set search_path='' as $b$
    begin
      perform pg_advisory_xact_lock(hashtext('jni_order_rate'));
      if (select count(*) from public.orders where customer_email=new.customer_email and created_at > now() - interval '1 hour') >= 5
         or (select count(*) from public.orders where created_at > now() - interval '1 hour') >= 60 then
        raise exception 'Terlalu banyak pesanan. Coba lagi beberapa saat.' using errcode='PT429';
      end if;
      return new;
    end $b$ $f$;
    revoke all on function public.jni_order_rate() from public, anon, authenticated;
    create trigger jni_orders_rate before insert on public.orders for each row execute function public.jni_order_rate();
  end if;
end $$;
commit;
