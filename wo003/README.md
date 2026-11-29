# WO-003 · Master Owner

- Aplikasi: `wo002-preview/owner/` · sinkronisasi katalog: `wo002-preview/catalog.mjs`
- Database: `db/001_master_owner.sql` → `db/002_storage.sql` → `db/003_register_owner.sql` (ganti EMAIL_OWNER). Rollback: `db/900_rollback.sql`.
- Uji lokal (PostgreSQL 16 + tiruan REST/Auth/Storage, bukan Supabase asli): `test/run.sh <folder_screenshot>`.
- Data uji: centang "Data uji"; hanya tampil di preview dengan `?uji=1`.
