-- Jalankan SEKALI di SQL Editor setelah akun Owner ada di Authentication. Ganti EMAIL_OWNER.
insert into public.mo_owners(user_id) select id from auth.users where email = 'EMAIL_OWNER' and email_confirmed_at is not null;
select count(*) as owner_terdaftar from public.mo_owners;
