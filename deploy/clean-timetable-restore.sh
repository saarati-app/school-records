#!/usr/bin/env bash
# Explicit opt-in manual/post-publication hook. The protected dump is never
# restored into production and only the selected table's COPY text is parsed.
set -euo pipefail
umask 077
[[ "$-" != *x* && $# == 1 && "$1" =~ ^[0-9a-f]{64}$ ]] || exit 2
[[ "${HANI_CLEAN_TIMETABLE_RESTORE_CONFIRM:-}" == RESTORE_LAYOUT_ONLY ]] || exit 2
[[ "${HANI_STAGING_CONFIRM:-}" == INITIALIZE_SYNTHETIC_MRFQY_ONLY ]] || exit 2
[[ "$(id -u)" != 0 && "$(podman info --format '{{.Host.Security.Rootless}}')" == true ]] || exit 2
cd "$(git rev-parse --show-toplevel)"
state="$HOME/.hani-mrfqy-staging"
app=hani-mrfqy-stage-app
db=hani-mrfqy-stage-db
source deploy/clean-reset-functions.sh
export HANI_CLEAN_RESET_CONFIRM=RESET_EXCLUSIVE_SYNTHETIC_OWNER_ONLY
[[ -f "$state/release.sha" ]] && clean_reset_private "$state/release.sha" || exit 2
release=$(cat "$state/release.sha")
[[ "$release" =~ ^[a-f0-9]{40}$ && "$(git rev-parse HEAD)" == "$release" && "$(podman inspect --format '{{.ImageName}}' "$app")" == "localhost/hani-mrfqy-stage:$release" ]] || exit 2
rc=0
clean_reset_needed "$db" "$state" "$release" || rc=$?
[[ "$rc" == 1 ]] || { echo HANI_TIMETABLE_RESTORE_REFUSED_NO_VERIFIED_RESET; exit 3; }
mapfile -t marker < "$state/clean-reset-applied"
# The reset marker is already validated against the live database OID by
# clean_reset_needed. Validate the original restore receipt as well.
[[ -f "$CR_BACKUP/RESTORE_VERIFIED" && -f "$CR_BACKUP/SHA256SUMS" ]] && clean_reset_private "$CR_BACKUP/RESTORE_VERIFIED" && clean_reset_private "$CR_BACKUP/SHA256SUMS" || exit 3
mapfile -t receipt < "$CR_BACKUP/RESTORE_VERIFIED"
[[ ${#receipt[@]} == 6 && "${receipt[0]}" == "${marker[1]}" && "${receipt[1]}" =~ ^[1-9][0-9]*$ && "${receipt[2]}" == "${marker[2]}" && "${receipt[3]}" =~ ^[a-f0-9]{64}$ && "${receipt[4]}" =~ ^[a-f0-9]{64}$ && "${receipt[5]}" =~ ^[a-f0-9]{64}$ ]] || exit 3
# Reuse the original checksum/private-owner/receipt verification function.
CR_SHA="${marker[1]}"
CR_OLD_OID="${receipt[1]}"
CR_FRESH_OID="${receipt[2]}"
clean_reset_backup_verified || { echo HANI_TIMETABLE_RESTORE_REFUSED_CHECKSUM; exit 3; }
tmp=$(mktemp "$state/.timetable-layout.XXXXXX")
trap 'rm -f -- "$tmp"' EXIT
chmod 600 "$tmp"
# No database is restored; pg_restore only serializes this one table; its SQL
# is parsed as data in the application, never run. Bound extraction size.
(ulimit -f 49152; timeout 90s podman exec -i "$db" pg_restore --exit-on-error --data-only --table=hani_legacy_stage --file=- < "$CR_BACKUP/archive.dump" > "$tmp" 2>/dev/null) || { echo HANI_TIMETABLE_RESTORE_REFUSED_EXTRACTION; exit 3; }
[[ -s "$tmp" && "$(stat -c %s -- "$tmp")" -le 25165824 ]] || exit 3
podman exec -i "$app" node /app/server-development/clean-timetable-restore.cjs "$1" "${marker[2]}" "${marker[1]}" < "$tmp"
