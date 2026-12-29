#!/usr/bin/env python3
"""Private, narrowly reviewed app-only calendar update. No host actions."""
import datetime as dt, hashlib, json, os, pathlib, re, stat, sys, urllib.parse, runpy
OLD="3f0dada7ee30b7f20ea7d4fea860bf3f4dc2fe62"
NEW="dec688ead597acf499e8c9b58697d7fe7db8c2ba"
INTERMEDIATE="20094588c0e880be11aff52214c415bf68a947f5"
INTERMEDIATE_TREE="cc32358577c9d0ffe2fa838c4018fe36544494df"
TREE="b668ebfaf892f15fa327351308c6d5d3c9586a5c"
SCHOOL="hani-acceptance-synthetic"
BACKUP="105114ed861bfddf1631661e97b6aaf4d8557678ec3bc2a266758c7dc2a2c154"
PREVIOUS="b6662d85863906df308aecfb652f242a6b552182"
CONFIRM="UPDATE_EXACT_ACTIVE_SYNTHETIC_V567_APP_ONLY_V2"
FLAGS={
 "HANI_SECOND_TERM_RECORDS":"ENABLE_REVIEWED_SECOND_TERM_RECORDS_V1",
 "HANI_SCHOOL_CALENDAR":"ENABLE_REVIEWED_SCHOOL_CALENDAR_V1",
 "HANI_ADMINISTRATION_REQUESTS":"ENABLE_REVIEWED_ADMINISTRATION_REQUESTS_V1",
 "HANI_PORTFOLIO_EVIDENCE_SELECTION":"ENABLE_REVIEWED_PORTFOLIO_EVIDENCE_SELECTION_V1",
 "HANI_FULL_FEATURE_PREPARE_ONLY":"",
 "HANI_SECOND_TERM_PORTFOLIO":"ENABLE_REVIEWED_SECOND_TERM_PORTFOLIO_V1",
 "HANI_ACADEMIC_TERMS":"ENABLE_ACADEMIC_TERMS_V1",
 "HANI_STAFF_RECONCILIATION_SYNTHETIC":"ENABLE_SYNTHETIC_RECONCILIATION_PREVIEW",
 "HANI_CLEAN_APPLICATION":"1","HANI_GRADE_ONLY_SCHOOL":SCHOOL,"HANI_PROJECT_OWNER_SCHOOL":SCHOOL,
 "HANI_PILOT_RELEASE_SHA":OLD,"HANI_PILOT_RELEASE_NUMBER":"66"
}
RELEASE_KEYS={"HANI_PILOT_RELEASE_SHA","HANI_PILOT_RELEASE_NUMBER","HANI_PILOT_DEPLOYED_AT"}
TERMS=("1448|1|2026-08-23|2027-01-06|1","1448|2|2027-01-17|2027-06-24|2")
PATHS={
 "server-development/school-calendar.cjs":("2a4470007a392405ad9321b65b3cc2edee892512","66c90ddf0d9e675404820a9e26f3be9ede52978b","e788cd142711586dc8925ed3caf3277f7f3c62e5cca2db9725cea46b5364b733"),
 "clean-v5/school-calendar.js":("7b5f28600d8d8944a313e20ffe46afe0300d1a5e","ef48fb24d45bd6af84bdb9dc88a7e34bad5f2817","ce2526247818dd6b65bb5ec7e2fd9e4b975eb39d93a6adb79a11edc7ec05c264"),
 "clean-v5/school.js":("6e6f3219c22b1cf1ee65a6abb668ddf721976bee","044171ba99edd1eeec4311ec930aad6b3fad8cfe","6e3b77232e0751dac994d2f8768f627317e914abc41c15a229ba8f39da2149e2"),
 "tests/hani-school-calendar-templates.test.cjs":("bd8e4414ef0289ad62ae8a82d6586a259d85d7e7","45216c5c9ce40388e501435e5e3f32ac2b3a014d","ce3080c0b83d8245684b5fedd9b1e91a90b954ecc9ec5f59a9ab1ef34456c065"),
 "tests/hani-school-calendar-official-holidays.pg.browser.cjs":("b5345aed76a05e937308632d446af887818b322b","6fa411535233748076ad8034e6a769b1427b80c0","4da75f1d34dd214032c39fa85c70a9542f44752dfd9c4bdc2bda2ee299e3e27c"),
 "clean-v5/app.js":("761f0c097ef563cc2fc3bf5489713ff79d7f5ad2","53e7587465bc6114623b446ceb638ab1b2a8fc1a","b7c8ed28bb3f085163ee884f023fb8e741a2f5098133e92aea7484977f82ad74"),
 "clean-v5/extras.js":("56503e5f3c3df903b5bff5bea48cab7643b3a465","5460343b16fc8dbeea634414f12e84683f27ed2a","9d95704d8479bd37222d6b6e1348c78bcf1a15c51380a8611ed3542ef1b517af"),
 "tests/hani-school-calendar.pg.browser.cjs":("ca46e0b5c3e9586a9eafae5cff74c7e552cc2aea","395574c50befee826dfd46e44d3ff42ab6741ce7","c52f5d95dafd8dfc255d1456f60ca2c78e6445f3e68796711c585e4d65693b3d"),
 "server-development/portfolio-selection-adapter.cjs":('926d7fd5362feb307f4db6923693f4b8ba426167', '9396b690208502afe4d2399a2e00260cb7b9b4fc', '12d9cf55f5ed9b194ab08421f3e73296527b24090ba88ac89a71d6ae875b18ee'),
 "server-development/teacher-portfolio-derived.cjs":('07678c725ef78117f9dae1cd7cc70c508bee2a85', '7bdf3bc71a95292ed4b2b702029149ae7c7537b2', '013f829bc8d2198e689025645c86188e641ba29361b699590a53d28d133633b0'),
 "server-development/portfolio-evidence-selection.cjs":('0ae8a74ff7bed9db0dbef8ab5d8b2efc82e0337d', 'd7c7e6d915117cd6c8746e633bd25d0f217ef758', '8bcbd3a09adecc7281144d52c615ebbf9f1a470ca444d56bd5c64e166472ff82'),
 "server-development/annual-portfolio.cjs":('2c384450aaa886f7d89af04179fa5d393907a87c', '861b45736d890eb1c1f3edfcc8d1fe49fe79cc2b', '40cde1f2ec8bef72a6275b1c54d6ea75f813bbdf0705ac7eda52c84e95bd655f'),
 "server-development/teacher-portfolio-pdf.cjs":('3a76c7fefde5c67ec19c6eabdec0256eb5178aba', 'bae392c94ce54d67bc8344fd9b68e1734295e6eb', '3f3bf20b893fa4f95d50da5e3b844022c4f5d6a2f7c32c80e7e1ada409c081d0'),
 "tests/annual-portfolio-selected-stability.pg.browser.cjs":('-', 'f328157d994991211372d71a15ac8205774ca1e2', '94559b3a657513608fed6b09f84a88d99bdff511cee042e2c02e9d781db5a25b')
}
RUNTIME={k:v for k,v in PATHS.items() if not k.startswith("tests/")}
HEX64=r"[a-f0-9]{64}"
def need(v):
 if not v: raise ValueError("Reviewed active update prerequisite refused")
def sha(data): return hashlib.sha256(data).hexdigest()
def file_sha(p):
 with open(p,"rb") as f: return hashlib.file_digest(f,"sha256").hexdigest()
def private(path):
 p=pathlib.Path(path);need(p.is_absolute() and p.resolve()==p and p.is_file() and not p.is_symlink())
 st=p.stat();need(st.st_uid==os.getuid() and stat.S_IMODE(st.st_mode)==0o600 and st.st_size>0)
 return p
def read_private(path): return json.loads(private(path).read_text())
def time_ok(value): return isinstance(value,str) and re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ",value) and dt.datetime.fromisoformat(value.replace("Z","+00:00")).tzinfo is not None
def receipts(mig,act):
 need(set(mig)=={"format","previous_release","prepared_release","external_backup_sha256","local_backup_sha256","table_count","authoring_enabled","legacy_fingerprints_preserved"})
 need(mig["format"]=="HANI_FULL_FEATURE_PREPARED_V1" and mig["previous_release"]==PREVIOUS and mig["prepared_release"]==OLD and mig["external_backup_sha256"]==BACKUP and re.fullmatch(HEX64,mig["local_backup_sha256"]) and mig["table_count"]==58 and mig["authoring_enabled"] is False and mig["legacy_fingerprints_preserved"] is True)
 need(set(act)=={"format","release","authoring_enabled","scope","activated_at_utc"})
 need(act["format"]=="HANI_FULL_FEATURE_ACTIVATED_SYNTHETIC_V1" and act["release"]==OLD and act["authoring_enabled"] is True and act["scope"]==SCHOOL and time_ok(act["activated_at_utc"]))
def env_map(rows):
 need(isinstance(rows,list) and len(rows)>0);data={};hostdup=False
 for row in rows:
  need(isinstance(row,str) and "=" in row and not any(c in row for c in ("\n","\r","\0")))
  k,v=row.split("=",1);need(re.fullmatch("[A-Za-z_][A-Za-z0-9_]*",k))
  if k in data:
   need(k=="HOSTNAME" and not hostdup and data[k]==v and bool(v));hostdup=True
  else:data[k]=v
 return data
def plan(mig,act,rows,published_at):
 receipts(mig,act);d=env_map(rows)
 need(all(d.get(k)==v for k,v in FLAGS.items()) and time_ok(d.get("HANI_PILOT_DEPLOYED_AT")) and time_ok(published_at))
 need(d.get("HANI_LOCAL_ACCEPTANCE","")!="1" and d.get("NODE_TLS_REJECT_UNAUTHORIZED","")!="0" and not d.get("HANI_FULL_FEATURE_MIGRATION_CONFIRM") and not d.get("HANI_FULL_FEATURE_ACTIVATION_CONFIRM"))
 need(re.fullmatch(r"[a-f0-9]{40}",d.get("HANI_CLEAN_GENERATION","")) and d.get("HOSTNAME"))
 u=urllib.parse.urlsplit(d.get("HANI_DATABASE_URL",""));need(u.scheme in ("postgres","postgresql") and u.hostname=="127.0.0.1" and u.username=="hani" and u.password and u.path=="/hani_acceptance" and not u.query and not u.fragment)
 new={**d,"HANI_PILOT_RELEASE_SHA":NEW,"HANI_PILOT_RELEASE_NUMBER":"67","HANI_PILOT_DEPLOYED_AT":published_at}
 need({k for k in new if new[k]!=d.get(k)}==RELEASE_KEYS)
 return new
def create_private(path,content):
 p=pathlib.Path(path);need(p.is_absolute() and p.parent.resolve()==p.parent and p.parent.is_dir())
 fd=os.open(p,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
 with os.fdopen(fd,"w") as f:f.write(content);f.flush();os.fsync(f.fileno())
def expected_env(path):
 rows=private(path).read_text().splitlines();d=env_map(rows);need(len(d)==len(rows));return d
def verify_source(root,diff,blobs):
 need(set(pathlib.Path(diff).read_text().splitlines())==set(PATHS))
 data=pathlib.Path(blobs).read_text().splitlines();need(len(data)==len(PATHS))
 for row in data:
  path,before,after=row.split("\t");need(path in PATHS and (before,after)==PATHS[path][:2])
  p=root/path;need(p.resolve()==p and p.is_file() and not p.is_symlink() and file_sha(p)==PATHS[path][2])
def verify_sql(root,old,new):
 # Exact inherited 25+3 approved SQL files, neither new nor removed.
 base=runpy.run_path(str(root/"deploy/mrfqy-full-feature-plan.py")); baseline=json.loads((root/"deploy/school-full-feature-baseline.json").read_text())["sql"]
 exact={**baseline,**{f:h for f,h,*_ in base["MIGRATIONS"]}}
 need(len(exact)==28 and base["read_digest_file"](pathlib.Path(old))==exact and base["read_digest_file"](pathlib.Path(new))==exact)
 need({p.relative_to(root/"server-development").as_posix():file_sha(p) for p in (root/"server-development").rglob("*.sql")}==exact)
def verify_runtime_digests(path):
 rows=pathlib.Path(path).read_text().splitlines();need(len(rows)==len(RUNTIME));found={}
 for line in rows:
  h,p=line.split("  ",1);need(p.startswith("/app/"));found[p[5:]]=h
 need(found=={k:v[2] for k,v in RUNTIME.items()})
def verify_release(data,sha_,number,generation):
 need(data.get("sha")==sha_ and str(data.get("number"))==number and data.get("generation")==generation)
def verify_proc_caps(status):
 # Exactly the three independently measured fields from container PID 1.
 # Missing, duplicate, malformed, nonzero masks or NNP != 1 are refusals.
 need(isinstance(status,str));values={}
 for line in status.splitlines():
  m=re.fullmatch(r"(CapEff|CapBnd|NoNewPrivs):[ \t]+([0-9a-f]+)",line)
  need(m is not None and m.group(1) not in values)
  values[m.group(1)]=m.group(2)
 need(values=={"CapEff":"0000000000000000","CapBnd":"0000000000000000","NoNewPrivs":"1"})
def verify_host_security(old,new,old_proc,new_proc):
 # Podman may serialize drop=ALL as the exact list of default capabilities
 # removed rather than retaining "ALL". This host independently exposed
 # null inspect capability arrays. Never interpret null as zero: require
 # direct kernel /proc/1/status effective and bounding zero plus NNP 1.
 # Preserve original drop/add lists and every prior runtime security field.
 for d,proc in ((old,old_proc),(new,new_proc)):
  need(isinstance(d,dict) and all(k in d for k in ("ReadonlyRootfs","Privileged","CapDrop","CapAdd","SecurityOpt","RestartPolicy")))
  verify_proc_caps(proc)
  drop,add,security,restart=d["CapDrop"],d["CapAdd"],d["SecurityOpt"],d["RestartPolicy"]
  need(isinstance(drop,list) and len(drop)>0 and all(isinstance(x,str) and x for x in drop) and len(set(drop))==len(drop))
  need(add is None or type(add) is list and len(add)==0)
  need(d["ReadonlyRootfs"] is True and d["Privileged"] is False and isinstance(security,list) and any("no-new-privileges" in str(x) for x in security) and isinstance(restart,dict) and restart.get("Name")=="unless-stopped")
 keys={"ReadonlyRootfs","Privileged","CapDrop","CapAdd","SecurityOpt","RestartPolicy","NetworkMode","Tmpfs","Binds","PidMode","IpcMode","UTSMode","UsernsMode","Devices","Dns","DnsSearch","PublishAllPorts","PortBindings"}
 need({k:old.get(k) for k in keys}=={k:new.get(k) for k in keys})
def main(a):
 if a[0]=="plan":
  m,act,env,out,when=a[1:];new=plan(read_private(m),read_private(act),read_private(env),when);create_private(out,"".join(f"{k}={v}\n" for k,v in new.items()));print("HANI_ACTIVE_ENV_EXACT_TRANSITION")
 elif a[0]=="verify-env":
  need(env_map(json.load(sys.stdin))==expected_env(a[1]));print("HANI_ACTIVE_ENV_EXACT")
 elif a[0]=="verify-old-env":
  need(env_map(json.load(sys.stdin))==env_map(read_private(a[1])));print("HANI_ACTIVE_OLD_ENV_EXACT")
 elif a[0]=="host-config":
  old,new=map(read_private,a[1:3]);old_proc,new_proc=(private(x).read_text() for x in a[3:]);verify_host_security(old,new,old_proc,new_proc);print("HANI_ACTIVE_RUNTIME_SECURITY_EXACT")
 elif a[0]=="source":
  verify_source(pathlib.Path(a[1]),a[2],a[3]);print("HANI_ACTIVE_SOURCE_EXACT")
 elif a[0]=="sql":
  verify_sql(pathlib.Path(a[1]),a[2],a[3]);print("HANI_ACTIVE_SQL_ALL_28_EXACT")
 elif a[0]=="runtime":
  verify_runtime_digests(a[1]);print("HANI_ACTIVE_RUNTIME_TEN_FILES_EXACT")
 elif a[0]=="terms":
  need(tuple(sys.stdin.read().splitlines())==TERMS);print("HANI_ACTIVE_TERMS_EXACT")
 elif a[0]=="release":
  verify_release(json.load(sys.stdin),*a[1:]);print("HANI_ACTIVE_RELEASE_EXACT")
 elif a[0]=="source-paths":
  print("\n".join(sorted(PATHS)))
 elif a[0]=="runtime-paths":
  print("\n".join(sorted(RUNTIME)))
 elif a[0]=="value":
  need(a[2] in {"HANI_CLEAN_GENERATION","HANI_PILOT_DEPLOYED_AT"});print(expected_env(a[1])[a[2]])
 else:raise ValueError("Invalid mode")
if __name__=="__main__":
 try:main(sys.argv[1:])
 except Exception:
  print("Reviewed app-only update prerequisite refused; no private values printed",file=sys.stderr);sys.exit(8)
