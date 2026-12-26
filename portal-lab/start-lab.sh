#!/usr/bin/env bash
set -euo pipefail
# Ephemeral test data only: never connect to school databases or import real records.
[[ -n "${LAB_ACCESS_CODE:-}" ]] || exit 2
export LAB_DATABASE_URL=postgresql://node@127.0.0.1:5433/hani_portal_lab
pgbin=$(find /usr/lib/postgresql -type f -name initdb | head -1 | xargs dirname)
pgdata=$(mktemp -d /tmp/hani-portal-lab.XXXXXX)
"$pgbin/initdb" -D "$pgdata" --no-locale -A trust >/dev/null
"$pgbin/pg_ctl" -D "$pgdata" -o "-h 127.0.0.1 -p 5433 -k /tmp -c shared_buffers=24MB -c max_connections=12 -c work_mem=2MB -c maintenance_work_mem=12MB -c fsync=off -c synchronous_commit=off" -l "$pgdata/log" -w start >/dev/null
"$pgbin/createdb" -h 127.0.0.1 -p 5433 hani_portal_lab
exec node portal-lab/lab-server.cjs
