#!/usr/bin/env bash
# Tests the orchestration with mock commands only; no server or DB connection.
set -euo pipefail
umask 077
here=$(cd "$(dirname "$0")" && pwd); ref=3f0dada7ee30b7f20ea7d4fea860bf3f4dc2fe62
t=$(mktemp -d /tmp/hani-activation-mock.XXXXXX); trap 'rm -rf -- "$t"' EXIT
mkdir "$t/bin" "$t/repo" "$t/repo/deploy"
cp "$here"/mrfqy-full-feature-activate.sh "$here"/mrfqy-full-feature-activation-plan.py "$t/repo/deploy/"
cp "$1" "$t/repo/deploy/mrfqy-full-feature-plan.py"
cat > "$t/bin/git" <<'MOCK'
#!/bin/sh
case "$1 $2" in
 'rev-parse --show-toplevel') printf '%s\n' "$MOCK_ROOT/repo";;
 'rev-parse HEAD^') printf '%s\n' 3f0dada7ee30b7f20ea7d4fea860bf3f4dc2fe62;;
 'status --porcelain') :;;
 *) exit 9;;
esac
MOCK
cat > "$t/bin/podman" <<'MOCK'
#!/usr/bin/env python3
import os,sys,pathlib,json,runpy
try: os.fstat(9)
except OSError: pass
else: raise AssertionError("Podman child received operator lock")
a=sys.argv[1:];p=pathlib.Path(os.environ["MOCK_ROOT"]);home=pathlib.Path(os.environ["HOME"]);s=home/".hani-mrfqy-staging"; ref="3f0dada7ee30b7f20ea7d4fea860bf3f4dc2fe62"
with (home/"calls").open("a") as f:f.write(a[0]+" "+("detached" if a[:2]==["run","-d"] else a[1] if len(a)>1 else "")+"\n")
def flag(n):return (home/n).exists()
def put(n): (home/n).touch()
def rem(n): (home/n).unlink(missing_ok=True)
if a[0]=="info":print("true")
elif a[:2] in (["pod","exists"],["secret","inspect"]):pass
elif a[:2]==["container","exists"]:
 if a[-1]=="hani-mrfqy-stage-maintenance":sys.exit(1)
 sys.exit(0 if flag("candidate") else 1)
elif a[0]=="inspect":
 if "ImageName" in a[2]:print("localhost/hani-mrfqy-stage:"+ref+":running")
 elif "Config.Env" in a[2]:
  print((home/("env-active.json" if flag("candidate") else "env.json")).read_text())
 else:sys.exit(9)
elif a[0]=="exec":
 sql=a[-1]
 if "SELECT tablename FROM" in sql:
  print("\n".join(runpy.run_path(str(p/"repo/deploy/mrfqy-full-feature-plan.py"))["phase_tables"](58)))
 elif "hani_school_calendar_events" in sql:
  print("f" if flag("candidate-attempt") and os.getenv("MOCK_NONEMPTY_AFTER")=="1" else "t")
 elif "hani_sign_accounts" in sql:print("t")
 else:sys.exit(9)
elif a[:2]==["run","--rm"]:
 print("HANI_ACTIVATION_LEGACY_AUDIT_OK" if a[-2]=="-e" else "HANI_FULL_FEATURE_PRIVATE_RUNTIME_READY")
elif a[:2]==["run","-d"]:
 put("candidate-attempt")
 if os.getenv("MOCK_FAIL_START")=="1":sys.exit(8)
 ef=pathlib.Path(a[a.index("--env-file")+1]);(home/"env-active.json").write_text(json.dumps(ef.read_text().splitlines()+["HOSTNAME=fixture-pod"]));put("candidate");print("mock-container")
elif a[0]=="stop":put("stopped")
elif a[0]=="rename":put("renamed")
elif a[0]=="rm":rem("candidate")
elif a[0]=="start":put("rollback-ready")
else:sys.exit(9)
MOCK
cat > "$t/bin/curl" <<'MOCK'
#!/bin/sh
case "$*" in *release.json*) printf '%s\n' '{"sha":"3f0dada7ee30b7f20ea7d4fea860bf3f4dc2fe62"}';; esac
MOCK
cat > "$t/bin/sleep" <<'MOCK'
#!/bin/sh
exit 0
MOCK
chmod 700 "$t/bin/"*
export PATH="$t/bin:$PATH" MOCK_ROOT="$t" HANI_STAGING_CONFIRM=INITIALIZE_SYNTHETIC_MRFQY_ONLY HANI_FULL_FEATURE_ACTIVATION_CONFIRM=ACTIVATE_EXACT_PREPARED_SYNTHETIC_FULL_FEATURES_V1
setup(){
 export HOME="$t/$1"; mkdir -p -m700 "$HOME/.hani-mrfqy-staging"; printf '%s\n' "$ref" > "$HOME/.hani-mrfqy-staging/release.sha"; touch "$HOME/.hani-mrfqy-staging/tls.crt" "$HOME/.hani-mrfqy-staging/app.env"
 python3 - "$t/repo/deploy/mrfqy-full-feature-activation-plan.py" <<'PY'
import runpy,os,json,pathlib,sys
m=runpy.run_path(sys.argv[1]);h=pathlib.Path(os.environ["HOME"]);r=dict(format="HANI_FULL_FEATURE_PREPARED_V1",previous_release=m["PREVIOUS"],prepared_release=m["PREPARED"],external_backup_sha256=m["BACKUP"],local_backup_sha256="a"*64,table_count=58,authoring_enabled=False,legacy_fingerprints_preserved=True)
(h/".hani-mrfqy-staging/school-full-feature-migration.json").write_text(json.dumps(r));e={**m["PRE"],"HANI_DATABASE_URL":"postgres://hani:fixture@127.0.0.1/hani_acceptance","HOSTNAME":"fixture-pod"};(h/"env.json").write_text(json.dumps([f"{k}={v}" for k,v in e.items()]))
PY
}
cd "$t/repo"
setup preflight; bash deploy/mrfqy-full-feature-activate.sh "$ref" --check | grep -Fx HANI_SYNTHETIC_ACTIVATION_PREFLIGHT_READY_NO_WRITE; ! grep -q '^stop\|^run detached' "$HOME/calls"; echo PASS_MOCK_PREFLIGHT_NO_STOP
setup success; bash deploy/mrfqy-full-feature-activate.sh "$ref" --activate | grep -Fx HANI_SYNTHETIC_FULL_FEATURES_ACTIVE; test -f "$HOME/.hani-mrfqy-staging/school-full-feature-activated.json"; echo PASS_MOCK_ACTIVATE
setup failed; if MOCK_FAIL_START=1 bash deploy/mrfqy-full-feature-activate.sh "$ref" --activate > "$HOME/result"; then exit 1; fi; grep -Fx HANI_ACTIVATION_ROLLBACK_READY "$HOME/result"; test -f "$HOME/rollback-ready"; echo PASS_MOCK_START_FAILURE_ROLLBACK
setup nonempty; if MOCK_FAIL_START=1 MOCK_NONEMPTY_AFTER=1 bash deploy/mrfqy-full-feature-activate.sh "$ref" --activate > "$HOME/result"; then exit 1; fi; grep -Fx HANI_ACTIVATION_PRIVATE_RECOVERY_REQUIRED "$HOME/result"; test ! -f "$HOME/rollback-ready"; echo PASS_MOCK_NONEMPTY_NO_ROLLBACK
