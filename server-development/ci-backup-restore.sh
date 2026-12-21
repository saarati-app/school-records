#!/usr/bin/env bash
# CI only: isolated service container, no production connection or uploaded backup.
set -euo pipefail
umask 077
: "${HANI_CI_PG_CONTAINER:?missing isolated service container}"
[[ "${GITHUB_ACTIONS:-}" == true && "$HANI_CI_PG_CONTAINER" =~ ^[a-f0-9]{64}$ ]] || exit 2
tmp="$(mktemp -d)"
pg(){ docker exec -i "$HANI_CI_PG_CONTAINER" "$@"; }
cleanup(){ pg dropdb -U hani_test --if-exists hani_restore_test >/dev/null 2>&1 || true; rm -rf "$tmp"; }
trap cleanup EXIT
# Seed the opt-in staging schema before the isolated backup.
pg psql -X -v ON_ERROR_STOP=1 -U hani_test -d hani_test < "$GITHUB_WORKSPACE/server-development/legacy-stage.sql"
pg psql -X -v ON_ERROR_STOP=1 -U hani_test -d hani_test -c "INSERT INTO hani_legacy_stage(school,revision,payload,updated_by) VALUES ('ci-restore-stage',1,'{\"draft\":\"synthetic-backup\"}'::jsonb,'m') ON CONFLICT DO NOTHING"
pg pg_dump -U hani_test -Fc --no-owner --no-acl hani_test > "$tmp/backup.dump"
test -s "$tmp/backup.dump"
sha256sum "$tmp/backup.dump" > "$tmp/backup.sha256"
sha256sum -c "$tmp/backup.sha256"
pg createdb -U hani_test hani_restore_test
pg pg_restore -U hani_test --exit-on-error --no-owner --no-acl -d hani_restore_test < "$tmp/backup.dump"
# Compare the full public table inventory, including tables added by later migrations.
for db in hani_test hani_restore_test; do
  pg psql -X -v ON_ERROR_STOP=1 -U hani_test -d "$db" -Atc "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$tmp/$db.tables"
done
cmp "$tmp/hani_test.tables" "$tmp/hani_restore_test.tables"
test -s "$tmp/hani_test.tables"
mapfile -t tables < "$tmp/hani_test.tables"
verified=0
for table in "${tables[@]}"; do
  [[ "$table" =~ ^[a-z_][a-z0-9_]*$ ]] || exit 3
  for db in hani_test hani_restore_test; do
    pg psql -X -v ON_ERROR_STOP=1 -U hani_test -d "$db" -Atc "SELECT row_to_json(t)::text FROM $table t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$tmp/$db.$table"
  done
  cmp "$tmp/hani_test.$table" "$tmp/hani_restore_test.$table"
  echo "Verified restore: $table"
  verified=$((verified + 1))
done
[[ "$verified" -eq "${#tables[@]}" && "$verified" -ge 18 ]]
echo "Verified all public tables: $verified"
bash "$GITHUB_WORKSPACE/server-development/ci-verify-restored-sequences.sh" hani_test hani_restore_test
pg psql -X -v ON_ERROR_STOP=1 -U hani_test -d hani_restore_test -Atc "SELECT count(*) FROM hani_sign_pdf_archive WHERE encode(sha256(pdf),'hex') <> byte_digest" | grep -qx 0
pg psql -X -v ON_ERROR_STOP=1 -U hani_test -d hani_restore_test -Atc "SELECT count(*) > 0 FROM hani_sign_pdf_archive" | grep -qx t
# Validate application-level access and archived PDF bytes in the restored database.
NODE_PATH="$RUNNER_TEMP/hani-tests/node_modules" HANI_TEST_DB=postgresql://hani_test:isolated_ci_only@localhost:5432/hani_restore_test node --test "$GITHUB_WORKSPACE/tests/hani-backup-restore.test.cjs"
