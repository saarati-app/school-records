#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
source deploy/mrfqy-full-feature-lane-functions.sh
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
state="$work/state"; mkdir "$state"
verify=hani_verify_123_1
verify_created=true; old=b6662d85863906df308aecfb652f242a6b552182; release_sha=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
backup="$work/local.dump"; printf '%064d  %s\n' 1 "$backup" > "$backup.sha256"
export HANI_FULL_FEATURE_EXPECTED_BACKUP_SHA=ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff
python3 - "$work" <<'PY'
import runpy,sys,pathlib
m=runpy.run_path('deploy/mrfqy-full-feature-plan.py');p=pathlib.Path(sys.argv[1])
(p/'hani_acceptance.tables').write_text('\n'.join(m['phase_tables'](51))+'\n')
(p/'full-feature.hani_acceptance.tables').write_text('\n'.join(m['phase_tables'](58))+'\n')
PY
mapfile -t tables < "$work/hani_acceptance.tables"
for table in "${tables[@]}"; do printf '%064d\n' 1 > "$work/hani_acceptance.$table"; done
calls="$work/calls"
call(){ echo "$*" >> "$calls"; }
full_feature_apply(){ call "apply $1"; return 0; }
full_feature_tables(){ call "tables $1 $2"; return 0; }
full_feature_ready(){ call "ready $1"; [[ "${fixture_fail_verify:-false}" != true || "$1" == hani_acceptance ]]; }
full_feature_empty(){ call "empty $1"; [[ "${fixture_nonempty:-false}" != true ]]; }
digest_tables(){ local database=$1 prefix=$2 table; shift 2; call "digest $database $prefix"; for table in "$@"; do printf '%064d\n' 1 > "$work/$prefix.$table"; done; }
full_feature_apply_attempted=false;fixture_fail_verify=true
if full_feature_migrate; then echo 'Unsafe: failed restored runtime readiness accepted';exit 1;fi
! grep -Fxq 'apply hani_acceptance' "$calls"
[[ "$full_feature_apply_attempted" == false ]]
fixture_fail_verify=false; : > "$calls"
full_feature_migrate
[[ "$full_feature_apply_attempted" == true && "${#tables[@]}" == 58 && -f "$state/school-full-feature-migration.json" ]]
python3 - "$calls" "$state/school-full-feature-migration.json" <<'PY'
import sys,json
calls=open(sys.argv[1]).read().splitlines()
assert calls.index('ready hani_verify_123_1') < calls.index('apply hani_acceptance') < calls.index('ready hani_acceptance')
assert calls.index('digest hani_acceptance full-feature-before') < calls.index('apply hani_acceptance') < calls.index('digest hani_acceptance full-feature-after')
r=json.load(open(sys.argv[2]));assert r['table_count']==58 and not r['authoring_enabled']
PY
full_feature_tables(){ [[ "$2" == "${fixture_count:-58}" ]]; }
fixture_count=51; full_feature_rollback_safe
fixture_count=58;fixture_nonempty=false;full_feature_rollback_safe
fixture_nonempty=true;if full_feature_rollback_safe;then echo 'Unsafe: nonempty features permitted old rollback';exit 1;fi
fixture_count=55;fixture_nonempty=false;if full_feature_rollback_safe;then echo 'Unsafe: partial migration permitted old rollback';exit 1;fi
echo HANI_FULL_FEATURE_MOCK_RESTORED_READY_BEFORE_LIVE_AND_NO_DESTRUCTIVE_ROLLBACK_PASS
