#!/usr/bin/env bash
# Phase 1 backend tests: fresh local PostgreSQL, all migrations, then the Deno test suite.
# Needs PostgreSQL 16 binaries and Deno 2. Touches nothing outside a temp folder.
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
"$HERE/db.sh" start >/dev/null || { echo "BLOCKED: could not start local PostgreSQL"; exit 2; }
trap '"$HERE/db.sh" stop' EXIT
cd "$HERE" && deno test --allow-net --allow-env --allow-read --allow-sys --node-modules-dir=none backend.test.ts "$@"
