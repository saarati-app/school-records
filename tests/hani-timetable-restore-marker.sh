#!/usr/bin/env bash
set -euo pipefail
umask 077
root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT
# Run only the precise post-commit hook with a disposable synthetic wrapper;
# no Podman, database, Git checkout, live generation or private backup involved.
sed -n '/^# The explicit private-layout recovery/,/^echo "HANI_STAGE_RELEASE_NUMBER/p' "$root/deploy/mrfqy-staging-update.sh" | sed '$d' > "$work/hook.sh"
[[ -s "$work/hook.sh" ]]
cd "$work"; mkdir deploy state
state="$work/state"; clean_mode=true; clean_generation="$(printf 'a%.0s' {1..40})"
sha="$(printf 'b%.0s' {1..64})"
clean_reset_private(){ [[ -O "$1" && ! -L "$1" && "$(stat -c '%a' "$1")" == 600 ]]; }
cat > deploy/clean-timetable-restore.sh <<'STUB'
#!/usr/bin/env bash
[[ "$HANI_CLEAN_TIMETABLE_RESTORE_CONFIRM" == RESTORE_LAYOUT_ONLY ]]
printf 'x\n' >> invoked
if [[ -e simulate-refusal ]]; then echo HANI_TIMETABLE_RESTORE_REFUSED_SOURCE_MISMATCH; exit 1; fi
echo HANI_TIMETABLE_RESTORED_LAYOUT_ONLY
STUB
echo 'invalid-marker' > deploy/clean-timetable-restore.txt
out="$(source "$work/hook.sh")"
[[ "$out" == HANI_TIMETABLE_RESTORE_REFUSED_INVALID_RELEASE_MARKER && ! -e invoked && ! -e "$state/clean-timetable-restore-attempted" ]]
printf 'restore-layout-only %s\n' "$sha" > deploy/clean-timetable-restore.txt
out="$(source "$work/hook.sh")"
[[ "$out" == HANI_TIMETABLE_RESTORED_LAYOUT_ONLY && "$(wc -l < invoked)" == 1 ]]
receipt="$state/clean-timetable-restore-attempted"
[[ "$(stat -c '%a' "$receipt")" == 600 && "$(tail -1 "$receipt")" == RESTORED_LAYOUT_ONLY ]]
out="$(source "$work/hook.sh")"
[[ "$out" == HANI_TIMETABLE_RESTORE_ALREADY_ATTEMPTED && "$(wc -l < invoked)" == 1 ]]
# A distinct synthetic stage fails closed. The next release never retries it.
mkdir state-other; state="$work/state-other"; touch simulate-refusal
out="$(source "$work/hook.sh")"
[[ "$out" == HANI_TIMETABLE_RESTORE_REFUSED_SOURCE_MISMATCH && "$(wc -l < invoked)" == 2 ]]
[[ "$(tail -1 "$state/clean-timetable-restore-attempted")" == REFUSED ]]
out="$(source "$work/hook.sh")"
[[ "$out" == HANI_TIMETABLE_RESTORE_ALREADY_ATTEMPTED && "$(wc -l < invoked)" == 2 ]]
echo HANI_TIMETABLE_RELEASE_MARKER_ONCE_AND_REFUSAL_NONBLOCKING_PASS
