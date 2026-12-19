#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
: "${HANI_BACKUP_KEY_FILE:?Set path to private backup passphrase file}"
test -r "$HANI_BACKUP_KEY_FILE"
mkdir -p backups
name="backups/hani-acceptance-$(date -u +%Y%m%dT%H%M%SZ).dump.gpg"
tmp="$(mktemp backups/.encrypted.XXXXXX)"
trap 'rm -f "$tmp"' EXIT
docker compose exec -T db pg_dump -U hani -d hani_acceptance -Fc | gpg --batch --yes --pinentry-mode loopback --passphrase-file "$HANI_BACKUP_KEY_FILE" --symmetric --cipher-algo AES256 --output "$tmp"
test -s "$tmp"
gpg --batch --pinentry-mode loopback --passphrase-file "$HANI_BACKUP_KEY_FILE" --decrypt "$tmp" | docker compose exec -T db pg_restore -l >/dev/null
mv "$tmp" "$name"
sha256sum "$name" > "$name.sha256"
echo "$name"
