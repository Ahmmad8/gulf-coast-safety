#!/usr/bin/env bash
# Phase 1 backend tests: fresh local PostgreSQL, all migrations, then the Deno test suite.
# Needs PostgreSQL 16 binaries and Deno 2. Uses only a temp folder made by db.sh.
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
DIR=$("$HERE/db.sh" start | tail -1) || { echo "BLOCKED: could not start local PostgreSQL"; exit 2; }
trap '"$HERE/db.sh" stop "$DIR"' EXIT
cd "$HERE" && deno test --allow-net --allow-env --allow-read --allow-run --allow-write=/tmp --allow-sys --node-modules-dir=none backend.test.ts portal.test.ts outreach.test.ts "$@"
