#!/usr/bin/env python3
"""Private, exact synthetic activation plan; never prints environment data."""
import json, os, pathlib, re, stat, sys, urllib.parse
PREPARED="3f0dada7ee30b7f20ea7d4fea860bf3f4dc2fe62"
PREVIOUS="b6662d85863906df308aecfb652f242a6b552182"
BACKUP="105114ed861bfddf1631661e97b6aaf4d8557678ec3bc2a266758c7dc2a2c154"
SCHOOL="hani-acceptance-synthetic"
CONFIRM="ACTIVATE_EXACT_PREPARED_SYNTHETIC_FULL_FEATURES_V1"
OFF={"HANI_SECOND_TERM_RECORDS":"ENABLE_REVIEWED_SECOND_TERM_RECORDS_V1","HANI_SCHOOL_CALENDAR":"ENABLE_REVIEWED_SCHOOL_CALENDAR_V1","HANI_ADMINISTRATION_REQUESTS":"ENABLE_REVIEWED_ADMINISTRATION_REQUESTS_V1","HANI_PORTFOLIO_EVIDENCE_SELECTION":"ENABLE_REVIEWED_PORTFOLIO_EVIDENCE_SELECTION_V1"}
PRE={"HANI_FULL_FEATURE_PREPARE_ONLY":"VERIFY_EXACT_SYNTHETIC_FULL_FEATURES_V1","HANI_SECOND_TERM_PORTFOLIO":"ENABLE_REVIEWED_SECOND_TERM_PORTFOLIO_V1","HANI_ACADEMIC_TERMS":"ENABLE_ACADEMIC_TERMS_V1","HANI_STAFF_RECONCILIATION_SYNTHETIC":"ENABLE_SYNTHETIC_RECONCILIATION_PREVIEW","HANI_CLEAN_APPLICATION":"1","HANI_GRADE_ONLY_SCHOOL":SCHOOL,"HANI_PROJECT_OWNER_SCHOOL":SCHOOL,"HANI_PILOT_RELEASE_SHA":PREPARED}
def need(x):
    if not x: raise ValueError("activation prerequisite refused")
def read_private(path):
    p=pathlib.Path(path); need(p.is_absolute() and p.resolve()==p and p.is_file() and not p.is_symlink())
    s=p.stat();need(s.st_uid==os.getuid() and stat.S_IMODE(s.st_mode)==0o600)
    return json.loads(p.read_text())
def plan(receipt,env):
    need(set(receipt)=={"format","previous_release","prepared_release","external_backup_sha256","local_backup_sha256","table_count","authoring_enabled","legacy_fingerprints_preserved"})
    need(receipt["format"]=="HANI_FULL_FEATURE_PREPARED_V1" and receipt["previous_release"]==PREVIOUS and receipt["prepared_release"]==PREPARED and receipt["external_backup_sha256"]==BACKUP and re.fullmatch("[a-f0-9]{64}",receipt["local_backup_sha256"]) and receipt["table_count"]==58 and receipt["authoring_enabled"] is False and receipt["legacy_fingerprints_preserved"] is True)
    need(isinstance(env,list) and len(env)>0); data={}
    for item in env:
        need(isinstance(item,str) and "=" in item and "\n" not in item and "\r" not in item and "\0" not in item)
        k,v=item.split("=",1);need(re.fullmatch("[A-Za-z_][A-Za-z0-9_]*",k) and k not in data);data[k]=v
    need(all(data.get(k)==v for k,v in PRE.items()))
    need(all(not data.get(k) for k in OFF))
    need(data.get("HANI_LOCAL_ACCEPTANCE","")!="1" and data.get("NODE_TLS_REJECT_UNAUTHORIZED","")!="0")
    need(not data.get("HANI_FULL_FEATURE_ACTIVATION_CONFIRM") and not data.get("HANI_FULL_FEATURE_MIGRATION_CONFIRM"))
    u=urllib.parse.urlsplit(data.get("HANI_DATABASE_URL",""))
    need(u.scheme in ("postgres","postgresql") and u.hostname=="127.0.0.1" and u.username=="hani" and u.path=="/hani_acceptance" and u.password and not u.query and not u.fragment)
    new=dict(data);new.update(OFF);new["HANI_FULL_FEATURE_PREPARE_ONLY"]=""
    need({k for k in new if new[k]!=data.get(k)}==set(OFF)|{"HANI_FULL_FEATURE_PREPARE_ONLY"})
    return new
def verify_started(rows, expected):
    """Podman starts in a shared hostname namespace and appends HOSTNAME twice.
    Permit only two identical HOSTNAME entries that match the reviewed value.
    Every other key/value (including all security flags) must match exactly.
    """
    need(isinstance(rows,list) and isinstance(expected,dict))
    data={};hostdup=False
    for row in rows:
        need(isinstance(row,str) and "=" in row and "\n" not in row and "\r" not in row and "\0" not in row)
        k,v=row.split("=",1);need(re.fullmatch("[A-Za-z_][A-Za-z0-9_]*",k))
        if k in data:
            need(k=="HOSTNAME" and not hostdup and data[k]==v)
            hostdup=True
        else:data[k]=v
    need(data==expected)
    return hostdup
def main():
    if len(sys.argv)==3 and sys.argv[1]=="--verify-started":
        p=pathlib.Path(sys.argv[2]); need(p.is_absolute() and p.resolve()==p and p.is_file() and not p.is_symlink())
        st=p.stat();need(st.st_uid==os.getuid() and stat.S_IMODE(st.st_mode)==0o600)
        rows=p.read_text().splitlines();expected=dict(v.split("=",1) for v in rows);need(len(expected)==len(rows))
        dup=verify_started(json.load(sys.stdin),expected)
        print("HANI_SYNTHETIC_ACTIVATION_ENV_EXACT_HOSTNAME_DUPLICATE" if dup else "HANI_SYNTHETIC_ACTIVATION_ENV_EXACT")
        return
    need(len(sys.argv)==4)
    new=plan(read_private(sys.argv[1]),read_private(sys.argv[2]))
    p=pathlib.Path(sys.argv[3]);need(p.is_absolute() and p.parent.resolve()==p.parent and p.parent.is_dir())
    fd=os.open(p,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
    with os.fdopen(fd,"w") as f:
        for k,v in new.items(): f.write(f"{k}={v}\n")
    print("HANI_SYNTHETIC_ACTIVATION_ENV_REVIEWED")
if __name__=="__main__":
    try: main()
    except Exception:
        print("Reviewed activation preflight refused; no credentials or data emitted.",file=sys.stderr);sys.exit(8)
