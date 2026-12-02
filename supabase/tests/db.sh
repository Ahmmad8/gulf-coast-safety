#!/usr/bin/env bash
# Throwaway local PostgreSQL 16 for the backend tests.
#
#   db.sh start          creates a NEW temp folder, starts PostgreSQL there, loads the stub,
#                        all migrations and the test grants; prints the folder path.
#   db.sh stop <folder>  stops that server and deletes that folder.
#
# Safety: the folder is always made by mktemp under /tmp with a fixed prefix, and a marker file
# is written inside it. stop deletes a folder ONLY if its path matches /tmp/gcs-pgtest.XXXXXX
# exactly AND it contains the marker. There is no way to point this script at another folder.
set -euo pipefail
PGBIN=/usr/lib/postgresql/16/bin
PORT=54329
MARKER=.gcs-pgtest-owned
ROOT=$(cd "$(dirname "$0")/.." && pwd)
as_pg() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }

is_ours() {
  local d="$1"
  [[ "$d" =~ ^/tmp/gcs-pgtest\.[A-Za-z0-9]{6}$ ]] && [ -d "$d" ] && [ ! -L "$d" ] && [ -f "$d/$MARKER" ]
}

case "${1:-}" in
  start)
    DIR=$(mktemp -d /tmp/gcs-pgtest.XXXXXX)
    touch "$DIR/$MARKER"
    [ "$(id -u)" = 0 ] && chown postgres "$DIR"
    as_pg "$PGBIN/initdb -D $DIR/data -U postgres -A trust >/dev/null"
    as_pg "$PGBIN/pg_ctl -D $DIR/data -o '-p $PORT -k $DIR -h 127.0.0.1' -l $DIR/log -w start >/dev/null"
    P="psql -v ON_ERROR_STOP=1 -q -h $DIR -p $PORT -U postgres -d postgres"
    $P -f "$ROOT/tests/auth_stub.sql"
    for f in "$ROOT"/migrations/*.sql; do $P -f "$f"; done
    $P -f "$ROOT/tests/grants.sql"
    echo "$DIR"
    ;;
  stop)
    DIR="${2:-}"
    if ! is_ours "$DIR"; then
      echo "Refusing to delete '$DIR': not a test folder created by db.sh" >&2
      exit 1
    fi
    as_pg "$PGBIN/pg_ctl -D $DIR/data -m fast stop >/dev/null" || true
    rm -rf -- "$DIR"
    ;;
  *)
    echo "usage: db.sh start | db.sh stop <folder printed by start>" >&2
    exit 2
    ;;
esac
