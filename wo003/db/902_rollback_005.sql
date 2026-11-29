-- Mengembalikan keadaan sebelum 005 (termasuk hak lama pada tabel warisan).
begin;
do $$ declare t text; begin
  if to_regclass('public.orders') is not null then drop trigger if exists jni_orders_rate on public.orders; end if;
  foreach t in array array['consultations','items','configurations','offers','requests','request_files'] loop
    execute format('drop trigger if exists %I on public.%I', 'cs_'||t||'_rate', 'cs_'||t);
  end loop;
end $$;
drop function if exists public.jni_order_rate();
drop function if exists public.cs_rate_limit();
drop table if exists public.cs_rate;
alter default privileges for role postgres in schema public grant truncate, references, trigger on tables to anon, authenticated;
do $$ declare p text := 'truncate, references, trigger'; begin
  if current_setting('server_version_num')::int >= 170000 then
    p := p || ', maintain';
    alter default privileges for role postgres in schema public grant maintain on tables to anon, authenticated;
  end if;
  -- Hak lama persis seperti hasil audit 29-11-2026.
  if to_regclass('public.user_roles') is not null then
    execute format('grant %s on public.admin_audit_log, public.order_items, public.orders, public.products, public.user_roles to authenticated', p);
    execute format('grant %s on public.products, public.user_roles to anon', p);
  end if;
  if to_regprocedure('public.jni_audit_row_change()') is not null then
    grant execute on function public.jni_audit_row_change() to public; end if;   -- keadaan asli: ACL bawaan (PUBLIC)
end $$;
commit;
