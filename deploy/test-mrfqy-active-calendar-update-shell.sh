#!/usr/bin/env bash
# Orchestration simulation only. No host, SSH, Podman, or database access.
set -euo pipefail
umask 077
here=$(cd "$(dirname "$0")" && pwd -P)
src=$(realpath "$1")
old=3f0dada7ee30b7f20ea7d4fea860bf3f4dc2fe62; new=dec688ead597acf499e8c9b58697d7fe7db8c2ba
t=$(mktemp -d /tmp/hani-active-update-mock.XXXXXX); trap 'rm -rf -- "$t"' EXIT
mkdir "$t/bin" "$t/repo" "$t/repo/deploy" "$t/repo/server-development" "$t/repo/tests" "$t/repo/clean-v5"
cp "$src/deploy/"{mrfqy-full-feature-plan.py,school-full-feature-baseline.json,stream-table-digests.py} "$t/repo/deploy/"
cp "$src/Dockerfile.clean" "$t/repo/"
while IFS= read -r -d '' p; do d="$t/repo/${p#"$src/"}"; mkdir -p "$(dirname "$d")"; cp "$p" "$d"; done < <(find "$src/server-development" -name '*.sql' -print0)
while IFS= read -r p; do cp "$src/$p" "$t/repo/$p"; done < <(python3 "$here/mrfqy-active-calendar-update-plan.py" source-paths)
cat > "$t/bin/git" <<'MOCK'
#!/usr/bin/env python3
import os,sys,runpy,subprocess,pathlib
p=pathlib.Path(os.environ["MOCK_ROOT"]);r=p/"repo";m=runpy.run_path(os.environ["MOCK_PLAN"]);a=sys.argv[1:]
if a==["rev-parse","--show-toplevel"]:print(r)
elif a==["rev-parse","HEAD"]:print(m["NEW"])
elif a==["rev-parse","HEAD^"]:print(m["INTERMEDIATE"])
elif a==["rev-parse","HEAD^^"]:print(m["OLD"])
elif a==["rev-parse",m["INTERMEDIATE"]+"^{tree}"]:print(m["INTERMEDIATE_TREE"])
elif a==["rev-parse","HEAD^{tree}"]:print(m["TREE"])
elif a==["status","--porcelain"]:pass
elif a[:2]==["cat-file","-e"]:
 rev,path=a[2].split(":",1);sys.exit(1 if m["PATHS"][path][0]=="-" else 0)
elif a[:2]==["diff","--name-only"]:print("\n".join(sorted(m["PATHS"])))
elif a[0]=="rev-parse":
 rev,path=a[1].split(":",1);print(m["PATHS"][path][int(rev==m["NEW"])])
elif a[0]=="show":print("mock-old-image:"+a[1])
elif a[0]=="archive":subprocess.run(["tar","-cf","-","-C",str(r),"."],check=True)
else:raise AssertionError(a)
MOCK
cat > "$t/bin/podman" <<'MOCK'
#!/usr/bin/env python3
import os,sys,pathlib,json,runpy,hashlib,subprocess
try: os.fstat(9)
except OSError: pass
else: raise AssertionError("Podman child received operator lock")
a=sys.argv[1:];p=pathlib.Path(os.environ["MOCK_ROOT"]);home=pathlib.Path(os.environ["HOME"]);m=runpy.run_path(os.environ["MOCK_PLAN"]);root=p/"repo";s=home/".hani-mrfqy-staging";old=m["OLD"];new=m["NEW"];oldimage="localhost/hani-mrfqy-stage:"+old;newimage="localhost/hani-mrfqy-stage:"+new
with (home/"calls").open("a") as f:f.write(a[0]+" "+("detached" if a[:2]==["run","-d"] else a[1] if len(a)>1 else "")+"\n")
def flag(n):return (home/n).exists()
def put(n): (home/n).touch()
def rem(n): (home/n).unlink(missing_ok=True)
def active_image():return newimage if flag("candidate") else oldimage
def active_state():return "exited" if flag("stopped-current") else "running"
def emit_digest(d):
 for path in sorted(d):print(d[path]+"  "+path)
if a[0]=="info":print("true")
elif a[:2] in (["pod","exists"],["secret","inspect"],["volume","exists"]):pass
elif a[:2]==["container","exists"]:
 if a[-1]=="hani-mrfqy-stage-maintenance":sys.exit(1)
 sys.exit(0 if not flag("old-renamed") or flag("candidate") else 1)
elif a[:2]==["image","exists"]:sys.exit(0 if flag("built") else 1)
elif a[:2]==["image","inspect"]:
 q=a[3];print("a"*64 if a[-1]==oldimage else "b"*64) if ".Id" in q else print('{"User":"node","Cmd":["node","server-development/start.cjs"]}')
elif a[0]=="inspect":
 q=a[2]
 if "ImageName" in q:
  print(active_image()+(":"+active_state() if "State.Status" in q else ""))
 elif "State.Status" in q:print(active_state())
 elif "HostConfig" in q:print(json.dumps({"ReadonlyRootfs":True,"Privileged":False,"CapDrop":["CAP_CHOWN","CAP_DAC_OVERRIDE","CAP_FOWNER","CAP_SETGID","CAP_SETUID","CAP_SETPCAP","CAP_NET_BIND_SERVICE","CAP_KILL","CAP_SYS_CHROOT","CAP_AUDIT_WRITE","CAP_SETFCAP"],"CapAdd":[],"SecurityOpt":["no-new-privileges"],"RestartPolicy":{"Name":"unless-stopped"}}))
 elif "Config.Env" in q:print((home/("env-next.json" if flag("candidate") else "env.json")).read_text())
 elif ".Image" in q:print("a"*64)
 else:raise AssertionError(a)
elif a[0]=="exec":
 if "/proc/1/status" in a[-1]:
  if os.getenv("MOCK_MISSING_CAPS")=="1":sys.exit(9)
  if os.getenv("MOCK_NULL_CAPS")=="1":print("null")
  else:
   bad=os.getenv("MOCK_BAD_CAPS")=="1" or (flag("candidate") and os.getenv("MOCK_NEW_BAD_CAPS")=="1")
   print("CapEff:\t"+("0000000000000001" if bad else "0000000000000000")+"\nCapBnd:\t0000000000000000\nNoNewPrivs:\t1")
 elif "pg_dump" in a:print("MOCK SCHEMA")
 elif "-f" in a:
  sql=sys.stdin.read();assert "READ ONLY" in sql and "SELECT row_to_json(t)::text" in sql
  for line in sql.splitlines():
   if line.startswith("\\echo HANI_TABLE_BEGIN "):
    print(line[len("\\echo "):]);print('{"fixture":2}' if flag("candidate-attempt") and os.getenv("MOCK_MUTATED")=="1" else '{"fixture":1}')
 else:
  sql=a[-1];assert "PGOPTIONS=-cdefault_transaction_read_only=on" in a
  if "SELECT tablename FROM" in sql:print("\n".join(runpy.run_path(str(root/"deploy/mrfqy-full-feature-plan.py"))["phase_tables"](58)))
  elif "information_schema.columns" in sql:print("hani_sign_accounts|school\nhani_teacher_official_identity|school_id")
  elif "SELECT NOT EXISTS" in sql or "SELECT true AND NOT EXISTS" in sql:print("t")
  elif "SELECT academic_year,semester" in sql:print("\n".join(m["TERMS"]) if os.getenv("MOCK_WRONG_TERM")!="1" else "1448|2|2027-01-10|2027-06-23|1")
  else:raise AssertionError(a)
elif a[:2]==["run","--rm"]:
 if "full-feature-hosted-readiness.cjs" in a[-2]:print("HANI_FULL_FEATURE_PRIVATE_RUNTIME_READY")
 elif "HANI_ACTIVE_LEGACY_AUDIT_OK" in a[-1]:print("HANI_ACTIVE_LEGACY_AUDIT_OK")
 elif "sha256sum" in a:
  image=next(x for x in a if x.startswith("localhost/hani-mrfqy-stage:"))
  paths=a[a.index(image)+1:];dig={}
  for path in paths:
   rel=path[5:]
   if image==oldimage:dig[path]=hashlib.sha256(("mock-old-image:"+old+":"+rel+"\n").encode()).hexdigest()
   else:dig[path]=m["RUNTIME"][rel][2]
  emit_digest(dig)
 elif "find . -type f" in a[-1]:
  base=json.loads((root/"deploy/school-full-feature-baseline.json").read_text())["sql"]
  migration=runpy.run_path(str(root/"deploy/mrfqy-full-feature-plan.py"))["MIGRATIONS"]
  emit_digest({"./"+k:v for k,v in {**base,**{f:h for f,h,*_ in migration}}.items()})
 elif "find /app/clean-v5" in a[-1]:
  base=pathlib.Path((home/"buildcontext").read_text());d={}
  for folder in ("clean-v5","server-development"):
   for f in (base/folder).rglob("*"):
    if f.is_file():d["/app/"+f.relative_to(base).as_posix()]=hashlib.sha256(f.read_bytes()).hexdigest()
  emit_digest(d)
 else:raise AssertionError(a)
elif a[0]=="build":
 assert "--pull=never" in a and "Dockerfile.clean" not in a
 f=pathlib.Path(a[a.index("--file")+1]);assert f.read_text().startswith((root/"Dockerfile.clean").read_text()) and "FROM localhost" not in f.read_text()
 assert a[-1]!=str(root);(home/"buildcontext").write_text(a[-1]);put("built")
elif a[:2]==["run","-d"]:
 put("candidate-attempt")
 if os.getenv("MOCK_FAIL_START")=="1":sys.exit(8)
 ef=pathlib.Path(a[a.index("--env-file")+1]);rows=ef.read_text().splitlines()+["HOSTNAME=fixture-pod"];(home/"env-next.json").write_text(json.dumps(rows));put("candidate");rem("stopped-current");print("mock-container")
elif a[0]=="stop":put("stopped-current")
elif a[0]=="rename":
 if not flag("old-renamed"):put("old-renamed")
 elif flag("candidate"):rem("candidate")
 else:rem("old-renamed")
elif a[0]=="start":rem("stopped-current");put("rollback-ready")
else:raise AssertionError(a)
MOCK
cat > "$t/bin/curl" <<'MOCK'
#!/bin/sh
case "$*" in
 *release.json*) if test -f "$HOME/candidate"; then ref=dec688ead597acf499e8c9b58697d7fe7db8c2ba; n=67; else ref=3f0dada7ee30b7f20ea7d4fea860bf3f4dc2fe62; n=66; fi; printf '{"sha":"%s","number":%s,"generation":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}\n' "$ref" "$n";;
 *http_code*api/signing/me*|*http_code*api/signing/school-calendar*|*http_code*api/signing/administration-requests*|*http_code*api/signing/teacher-portfolio*) printf 401;;
 *http_code*) printf 410;;
esac
MOCK
printf '#!/bin/sh\nexit 0\n' > "$t/bin/sleep"
chmod 700 "$t/bin/"*
export PATH="$t/bin:$PATH" MOCK_ROOT="$t" MOCK_PLAN="$here/mrfqy-active-calendar-update-plan.py" HANI_STAGING_CONFIRM=INITIALIZE_SYNTHETIC_MRFQY_ONLY HANI_ACTIVE_CALENDAR_UPDATE_CONFIRM=UPDATE_EXACT_ACTIVE_SYNTHETIC_V567_APP_ONLY_V2
setup(){
 export HOME="$t/$1"; mkdir -p -m700 "$HOME/.hani-mrfqy-staging"; s="$HOME/.hani-mrfqy-staging"
 printf '%s\n' "$old" > "$s/release.sha"; touch "$s/tls.crt" "$s/full-feature-activation.lock"
 python3 - <<'PY'
import os,runpy,pathlib,json
m=runpy.run_path(os.environ["MOCK_PLAN"]);h=pathlib.Path(os.environ["HOME"]);s=h/".hani-mrfqy-staging"
r=dict(format="HANI_FULL_FEATURE_PREPARED_V1",previous_release=m["PREVIOUS"],prepared_release=m["OLD"],external_backup_sha256=m["BACKUP"],local_backup_sha256="a"*64,table_count=58,authoring_enabled=False,legacy_fingerprints_preserved=True)
a=dict(format="HANI_FULL_FEATURE_ACTIVATED_SYNTHETIC_V1",release=m["OLD"],authoring_enabled=True,scope=m["SCHOOL"],activated_at_utc="2026-12-29T07:00:00Z")
e={**m["FLAGS"],"HANI_DATABASE_URL":"postgresql://hani:mock@127.0.0.1/hani_acceptance","HOSTNAME":"fixture-pod","HANI_CLEAN_GENERATION":"a"*40,"HANI_PILOT_DEPLOYED_AT":"2026-12-29T06:00:00Z"}
(s/"school-full-feature-migration.json").write_text(json.dumps(r));(s/"school-full-feature-activated.json").write_text(json.dumps(a));(h/"env.json").write_text(json.dumps([f"{k}={v}" for k,v in e.items()]+["HOSTNAME=fixture-pod"]))
PY
 sha256sum "$s/school-full-feature-migration.json" "$s/school-full-feature-activated.json" > "$HOME/expected-receipts"
}
script="$here/mrfqy-active-calendar-update.sh"
cd "$t/repo"
setup check; bash "$script" "$new" --check | grep -Fx HANI_ACTIVE_UPDATE_PREFLIGHT_READ_ONLY; ! grep -Eq '^stop|^build|^run detached' "$HOME/calls"; echo PASS_CHECK_READ_ONLY
for case in MOCK_NULL_CAPS MOCK_MISSING_CAPS MOCK_BAD_CAPS; do
 setup "$case"; if env "$case=1" bash "$script" "$new" --update > "$HOME/result"; then exit 1; fi; ! grep -Eq '^stop|^build' "$HOME/calls"; echo PASS_"$case"_FAIL_CLOSED
done
setup wrongterm; if MOCK_WRONG_TERM=1 bash "$script" "$new" --update > "$HOME/result"; then exit 1; fi; ! grep -Eq '^stop|^build' "$HOME/calls"; echo PASS_WRONG_TERM_FAIL_CLOSED
setup success; bash "$script" "$new" --update | grep -Fx HANI_ACTIVE_CALENDAR_ANNUAL_APP_ONLY_UPDATE_READY_58_TABLES_UNCHANGED; [[ "$(cat "$s/release.sha")" == "$new" && -f "$s/active-calendar-update-$new.json" && -f "$HOME/old-renamed" ]]; sha256sum -c "$HOME/expected-receipts"; echo PASS_FULL_IMAGE_REPLACEMENT_RECEIPTS_PRESERVED
setup failure; if MOCK_FAIL_START=1 bash "$script" "$new" --update > "$HOME/result"; then exit 1; fi; grep -Fx HANI_ACTIVE_UPDATE_OLD_APP_ROLLBACK_READY "$HOME/result"; test -f "$HOME/rollback-ready"; [[ "$(cat "$s/release.sha")" == "$old" && ! -e "$s/active-calendar-update-$new.json" ]]; sha256sum -c "$HOME/expected-receipts"; echo PASS_OLD_ACTIVE_ROLLBACK
setup mutated; if MOCK_MUTATED=1 bash "$script" "$new" --update > "$HOME/result"; then exit 1; fi; grep -Fx HANI_ACTIVE_UPDATE_PRIVATE_RECOVERY_REQUIRED "$HOME/result"; test ! -f "$HOME/rollback-ready"; [[ "$(cat "$s/release.sha")" == "$old" && ! -e "$s/active-calendar-update-$new.json" ]]; echo PASS_CHANGED_DATA_NO_RESTORE_OR_AUTOMATIC_ROLLBACK

setup candidatecap; if MOCK_NEW_BAD_CAPS=1 bash "$script" "$new" --update > "$HOME/result"; then exit 1; fi; grep -Fx HANI_ACTIVE_UPDATE_OLD_APP_ROLLBACK_READY "$HOME/result"; test -f "$HOME/rollback-ready"; echo PASS_CANDIDATE_NONZERO_CAPABILITY_ROLLBACK
