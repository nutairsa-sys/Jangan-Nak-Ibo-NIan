-- Pemulihan 007: kembalikan definisi sebelum pemeriksaan sesi.
begin;
create or replace function public.mo_is_owner() returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.mo_owners o where o.user_id = auth.uid()) $$;
create or replace function public.cs_is_member() returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.cs_members m join auth.users u on u.id=m.user_id where m.user_id=auth.uid() and m.active and u.email_confirmed_at is not null) $$;
create or replace function public.cs_owns_request(p_id bigint) returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.cs_requests where id=p_id and user_id=auth.uid()) $$;
alter policy own_delete on public.cs_consultations using (user_id=auth.uid());
alter policy read_members on public.cs_members using (user_id=auth.uid() or public.mo_is_owner());
do $$ begin
  if to_regprocedure('public.jni_is_admin()') is not null then
    execute $f$ create or replace function public.jni_is_admin() returns boolean language sql stable security definer set search_path=public as
    $b$ select exists(select 1 from public.user_roles where user_id=auth.uid() and role='admin'); $b$ $f$;
    execute $f$ alter policy "admin read own role" on public.user_roles using (user_id=auth.uid() or public.jni_is_admin()) $f$;
  end if;
end $$;
drop function public.jni_session_alive();
commit;
