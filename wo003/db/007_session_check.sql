-- WO-005: token akses lama tidak boleh dipakai sesudah keluar. Pemeriksaan: sesi pada token masih ada di auth.sessions.
-- BELUM dipasang pada database bersama preview/production tanpa persetujuan Founder. Pemulihan: 904_rollback_007.sql
begin;
create function public.jni_session_alive() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from auth.sessions s
    where s.id = (nullif(current_setting('request.jwt.claims', true),'')::jsonb ->> 'session_id')::uuid
      and s.user_id = auth.uid() and (s.not_after is null or s.not_after > now()))
$$;
revoke all on function public.jni_session_alive() from public, anon, authenticated;
grant execute on function public.jni_session_alive() to authenticated;
create or replace function public.mo_is_owner() returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.mo_owners o where o.user_id = auth.uid()) and public.jni_session_alive() $$;
create or replace function public.cs_is_member() returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.cs_members m join auth.users u on u.id=m.user_id where m.user_id=auth.uid() and m.active and u.email_confirmed_at is not null) and public.jni_session_alive() $$;
create or replace function public.cs_owns_request(p_id bigint) returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.cs_requests where id=p_id and user_id=auth.uid()) and public.jni_session_alive() $$;
-- Dua jalur "data milik sendiri" yang tidak melewati fungsi di atas.
alter policy own_delete on public.cs_consultations using (user_id=auth.uid() and public.jni_session_alive());
alter policy read_members on public.cs_members using ((user_id=auth.uid() and public.jni_session_alive()) or public.mo_is_owner());
do $$ begin
  if to_regprocedure('public.jni_is_admin()') is not null then
    execute $f$ create or replace function public.jni_is_admin() returns boolean language sql stable security definer set search_path='' as
    $b$ select exists(select 1 from public.user_roles where user_id=auth.uid() and role='admin') and public.jni_session_alive(); $b$ $f$;
    execute $f$ alter policy "admin read own role" on public.user_roles using ((user_id=auth.uid() and public.jni_session_alive()) or public.jni_is_admin()) $f$;
  end if;
end $$;
commit;
