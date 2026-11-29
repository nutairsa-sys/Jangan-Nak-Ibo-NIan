#!/bin/sh
# Jalankan seluruh uji (root, PostgreSQL 16 sudah berjalan di /tmp/mopg:5499). Pemakaian: run.sh <folder_screenshot>
set -eu
cd "$(dirname "$0")"; W=/tmp/mopg/wo003; rm -rf "$W"; cp -r .. "$W"; chmod -R a+rX "$W"
P="runuser -u postgres -- psql -h /tmp/mopg -p 5499 -d mo -qAt"
sh setup_db.sh "$W"; echo "== Database & keamanan"; $P < db_test.sql | grep -E '^(FAIL|[0-9]+\|)' 
sh setup_db.sh "$W"; echo "== Browser acceptance"; timeout 500 python3 -B e2e.py "$1"
sh setup_db.sh "$W"; echo "== Layanan konsumen: database & hak akses"; $P < db_test_004.sql | grep -E '^(FAIL|[0-9]+\|)' || true
sh setup_db.sh "$W"; echo "== Layanan konsumen: browser acceptance"; timeout 500 python3 -B e2e_004.py "$1/wo004"
