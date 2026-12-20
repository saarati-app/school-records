#!/usr/bin/env bash
# CI only: no app credentials; uses the same isolated postgres container as the dump.
set -euo pipefail
umask 077
: "${HANI_CI_PG_CONTAINER:?missing isolated service container}"
[[ "${GITHUB_ACTIONS:-}" == true && "$HANI_CI_PG_CONTAINER" =~ ^[a-f0-9]{64}$ && "$#" == 2 ]] || exit 2
[[ "$1" == hani_test && "$2" == hani_restore_test ]] || exit 2
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
sql="$(dirname -- "${BASH_SOURCE[0]}")/ci-restore-sequences.sql"
for db in "$@"; do
  docker exec -i "$HANI_CI_PG_CONTAINER" psql -X -qAt -v ON_ERROR_STOP=1 -U hani_test -d "$db" < "$sql" > "$tmp/$db"
done
if ! test -s "$tmp/$1" || ! cmp -s "$tmp/$1" "$tmp/$2"; then
  echo "Restored public sequence definitions or next-ID state differ" >&2
  exit 1
fi
echo HANI_CI_RESTORE_SEQUENCE_STATE_VERIFIED
