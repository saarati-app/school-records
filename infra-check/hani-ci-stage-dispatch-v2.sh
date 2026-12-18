#!/usr/bin/env bash
# Root-owned restricted SSH dispatcher; executes only as the existing unprivileged deploy account.
set -euo pipefail
umask 077
export PATH=/usr/bin:/bin
[[ $(id -un) == hani-ci && $(id -u) != 0 ]] || exit 2
cmd=${SSH_ORIGINAL_COMMAND:-}
case "$cmd" in
  probe|run\ *) exec /usr/local/bin/hani-ci-probe.original ;;
esac
state="$HOME/.hani-mrfqy-staging"
if [[ "$cmd" == stage-status ]]; then
  if [[ ! -f "$state/release.sha" ]]; then echo HANI_STAGE_NOT_INITIALIZED; exit 0; fi
  release=$(cat "$state/release.sha")
  [[ "$release" =~ ^[[:xdigit:]]{40}$ ]] || exit 3
  curl -fsS --max-time 10 --cacert "$state/tls.crt" https://127.0.0.1:18443/readyz >/dev/null
  test "$(podman exec hani-mrfqy-stage-db psql -X -U postgres -d hani_acceptance -Atqc 'SELECT 1')" = 1
  echo "HANI_STAGE_READY $release"
  exit 0
fi
[[ "$cmd" =~ ^stage-(init|update)\ ([0-9a-f]{40})\ ([0-9]{1,20})\ ([0-9]{1,20})$ ]] || { echo 'Restricted staging command rejected'; exit 2; }
action=${BASH_REMATCH[1]}
sha=${BASH_REMATCH[2]}
full=${BASH_REMATCH[3]}
rehearsal=${BASH_REMATCH[4]}
repo=https://github.com/saarati-app/school-records.git
branch=hani-v5-6-development
export GIT_TERMINAL_PROMPT=0 GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null
exec 9>"$HOME/.hani-stage-operation-v2.lock"
flock -n 9 || { echo 'Staging operation already running'; exit 4; }
# No arbitrary refs: must be the current designated development branch head.
head=$(git ls-remote --exit-code "$repo" "refs/heads/$branch" | cut -f1)
[[ "$head" == "$sha" ]] || { echo 'Release is not the current development head'; exit 5; }
verify_run(){
  curl -fsS --connect-timeout 10 --max-time 30 "https://api.github.com/repos/saarati-app/school-records/actions/runs/$1" |
    python3 -c 'import json,sys; r=json.load(sys.stdin); sys.exit(0 if r["head_sha"]==sys.argv[1] and r["head_branch"]=="hani-v5-6-development" and r["event"]=="push" and r["workflow_id"]==int(sys.argv[2]) and r["status"]=="completed" and r["conclusion"]=="success" and r["repository"]["full_name"]=="saarati-app/school-records" else 1)' "$sha" "$2"
}
verify_run "$full" 456464363
verify_run "$rehearsal" 459580375
echo HANI_STAGE_RELEASE_CI_VERIFIED
work=$(mktemp -d "$HOME/.hani-stage-release.XXXXXX")
trap 'rm -rf -- "$work"' EXIT
git -c core.hooksPath=/dev/null clone --quiet --depth 1 --single-branch --branch "$branch" "$repo" "$work/source"
cd "$work/source"
[[ $(git rev-parse HEAD) == "$sha" && -z $(git status --porcelain) ]] || exit 5
case "$action" in
  init) script=deploy/mrfqy-staging-first.sh ;;
  update) script=deploy/mrfqy-staging-update.sh ;;
esac
[[ -f "$script" && ! -L "$script" ]] || { echo 'Requested staging operation not implemented in reviewed release'; exit 6; }
# Keep the lock in this dispatcher, not in Podman/conmon or other descendants.
HANI_STAGING_CONFIRM=INITIALIZE_SYNTHETIC_MRFQY_ONLY bash "$script" "$sha" 9>&-

