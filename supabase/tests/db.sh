#!/usr/bin/env bash
# Starts a throwaway local PostgreSQL 16 and loads the stub, migrations and test grants.
# Usage: supabase/tests/db.sh start | stop. Data lives in a temp folder and is deleted on stop.
set -euo pipefail
PGBIN=/usr/lib/postgresql/16/bin
DIR=${GCS_PGDATA:-/tmp/gcs-pgtest}
PORT=${GCS_PGPORT:-54329}
ROOT=$(cd "$(dirname "$0")/.." && pwd)
as_pg() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }
case "${1:-start}" in
  start)
    rm -rf "$DIR"; mkdir -p "$DIR"; [ "$(id -u)" = 0 ] && chown postgres "$DIR"
    as_pg "$PGBIN/initdb -D $DIR/data -U postgres -A trust >/dev/null"
    as_pg "$PGBIN/pg_ctl -D $DIR/data -o '-p $PORT -k $DIR -h 127.0.0.1' -l $DIR/log -w start >/dev/null"
    P="psql -v ON_ERROR_STOP=1 -q -h $DIR -p $PORT -U postgres -d postgres"
    $P -f "$ROOT/tests/auth_stub.sql"
    for f in "$ROOT"/migrations/*.sql; do $P -f "$f"; done
    $P -f "$ROOT/tests/grants.sql"
    echo "postgres://postgres@127.0.0.1:$PORT/postgres"
    ;;
  stop)
    as_pg "$PGBIN/pg_ctl -D $DIR/data -m fast stop >/dev/null" || true
    rm -rf "$DIR"
    ;;
esac
