#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
mkdir -p backups
name="backups/hani-acceptance-$(date -u +%Y%m%dT%H%M%SZ).dump"
tmp="$(mktemp backups/.pending.XXXXXX)"
trap 'rm -f "$tmp"' EXIT
docker compose exec -T db pg_dump -U hani -d hani_acceptance -Fc > "$tmp"
test -s "$tmp"
docker compose exec -T db pg_restore -l < "$tmp" >/dev/null
mv "$tmp" "$name"
sha256sum "$name" > "$name.sha256"
echo "$name"
