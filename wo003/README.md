# WO-003 · Master Owner

- Aplikasi: `wo002-preview/owner/` · sinkronisasi katalog: `wo002-preview/catalog.mjs`
- Database: `db/001_master_owner.sql` → `db/002_storage.sql` → `db/003_register_owner.sql` (ganti EMAIL_OWNER). Rollback: `db/900_rollback.sql`.
- Uji lokal (PostgreSQL 16 + tiruan REST/Auth/Storage, bukan Supabase asli): `test/run.sh <folder_screenshot>`.
- Data uji: centang "Data uji"; hanya tampil di preview dengan `?uji=1`.

## WO-004 · Layanan konsumen
- Pasang: `db/004_customer_service.sql` (sekali, setelah 001–003). Rollback: `db/901_rollback_004.sql` (menghapus data cs_*; unduh backup dulu).
- Frontend: `wo002-preview/service/` (menggantikan `catalog.mjs`), Master Owner: `wo002-preview/owner/`.
- Uji: `test/db_test_004.sql` dan `test/e2e_004.py`; keduanya dipanggil `test/run.sh` (gateway lokal, bukan Supabase asli).
- Akun konsumen: buat pengguna di Supabase Authentication, lalu daftarkan di Master Owner → Administration.
