#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
: "${HANI_BACKUP_KEY_FILE:?Set private passphrase file}"
: "${HANI_BACKUP_DEST:?Set independent mounted backup directory}"
test -d "$HANI_BACKUP_DEST"
test -w "$HANI_BACKUP_DEST"
mountpoint -q "$HANI_BACKUP_DEST" || { echo 'Independent backup mount required'; exit 1; }
exec 9>private/backup.lock
flock -n 9 || { echo 'Backup already running'; exit 1; }
name="$(bash backup-encrypted.sh)"
base="$(basename "$name")"
tmp="$(mktemp -d "$HANI_BACKUP_DEST/.hani.XXXXXX")"
trap 'rm -rf -- "$tmp"' EXIT
cp -- "$name" "$tmp/$base"
(cd "$tmp"; sha256sum "$base" > "$base.sha256"; sha256sum -c "$base.sha256")
test ! -e "$HANI_BACKUP_DEST/$base"
mv -- "$tmp/$base" "$HANI_BACKUP_DEST/$base"
mv -- "$tmp/$base.sha256" "$HANI_BACKUP_DEST/$base.sha256"
echo "Independent encrypted backup verified: $base"
