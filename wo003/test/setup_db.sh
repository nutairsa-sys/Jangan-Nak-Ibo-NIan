#!/bin/sh
# Basis data uji bersih. Pemakaian (root): setup_db.sh <wo003_dir> ; mencetak perintah PSQL.
set -eu
D=/tmp/mopg; P="runuser -u postgres -- psql -h $D -p 5499"
rm -f "$D/users.json"
$P -q -d postgres -c "drop database if exists mo with (force)" -c "drop role if exists anon" -c "drop role if exists authenticated" -c "create database mo encoding 'UTF8' locale 'C.UTF-8' template template0" >/dev/null 2>&1
for f in test/supabase_shim.sql db/001_master_owner.sql db/002_storage.sql db/004_customer_service.sql ${EXTRA:-}; do $P -q -v ON_ERROR_STOP=1 -d mo < "$1/$f" >/dev/null; done
