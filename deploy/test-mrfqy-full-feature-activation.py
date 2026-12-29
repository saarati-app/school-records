#!/usr/bin/env python3
import pathlib,runpy,copy,json,tempfile,os
m=runpy.run_path(str(pathlib.Path(__file__).with_name("mrfqy-full-feature-activation-plan.py")))
r=dict(format="HANI_FULL_FEATURE_PREPARED_V1",previous_release=m["PREVIOUS"],prepared_release=m["PREPARED"],external_backup_sha256=m["BACKUP"],local_backup_sha256="a"*64,table_count=58,authoring_enabled=False,legacy_fingerprints_preserved=True)
e={**m["PRE"],"HANI_DATABASE_URL":"postgres://hani:synthetic-fixture-only@127.0.0.1:5432/hani_acceptance","HANI_SUPERVISOR_STAFF_OVERVIEW":"ENABLE_REVIEWED_SUPERVISOR_STAFF_OVERVIEW_V1","HANI_SUPERVISOR_DAY_AGGREGATE":"","HANI_PRIVATE_FIXTURE_VALUE":"private=fake","HANI_PILOT_RELEASE_NUMBER":"66","HOSTNAME":"fixture-pod"}
def run(env=e,receipt=r): return m["plan"](receipt,[f"{k}={v}" for k,v in env.items()])
def reject(name,env=e,receipt=r):
    try: run(env,receipt)
    except (ValueError,TypeError,KeyError): print("PASS_REJECT_"+name)
    else: raise AssertionError(name)
x=run();assert all(x[k]==v for k,v in m["OFF"].items());assert x["HANI_FULL_FEATURE_PREPARE_ONLY"]=="";assert all(x[k]==v for k,v in e.items() if k!="HANI_FULL_FEATURE_PREPARE_ONLY");print("PASS_ONLY_EXACT_FIVE_CHANGES")
for k,v in [("prepared_release","f"*40),("external_backup_sha256","b"*64),("table_count",57),("authoring_enabled",True),("legacy_fingerprints_preserved",False)]:
    reject(k.upper(),receipt={**r,k:v})
for k,v in [("HANI_PROJECT_OWNER_SCHOOL","real-school"),("HANI_SECOND_TERM_PORTFOLIO",""),("HANI_ACADEMIC_TERMS",""),("HANI_STAFF_RECONCILIATION_SYNTHETIC",""),("HANI_SCHOOL_CALENDAR","ENABLE_REVIEWED_SCHOOL_CALENDAR_V1"),("HANI_DATABASE_URL","postgres://hani:fake@external.example/hani_acceptance"),("HANI_DATABASE_URL","postgres://postgres:fake@127.0.0.1/hani_acceptance"),("NODE_TLS_REJECT_UNAUTHORIZED","0"),("HANI_PRIVATE_FIXTURE_VALUE","bad\nline")]:
    reject(k,env={**e,k:v})
try:m["plan"](r,[f"{k}={v}" for k,v in e.items()]+["HANI_PROJECT_OWNER_SCHOOL=other"])
except ValueError:print("PASS_REJECT_DUPLICATE_ENV")
else:raise AssertionError("duplicate")
with tempfile.TemporaryDirectory() as d:
    p=pathlib.Path(d)/"receipt.json";p.write_text(json.dumps(r));p.chmod(0o600);assert m["read_private"](str(p))==r
    p.chmod(0o644)
    try:m["read_private"](str(p))
    except ValueError:print("PASS_REJECT_PUBLIC_RECEIPT")
    else:raise AssertionError("mode")
rows=[f"{k}={v}" for k,v in x.items()]
assert m["verify_started"](rows,x) is False
assert m["verify_started"](rows+["HOSTNAME=fixture-pod"],x) is True
print("PASS_EQUAL_HOSTNAME_DUPLICATE_ONLY")
for label,vals in [("CONFLICT_HOSTNAME",rows+["HOSTNAME=other"]),("TRIPLE_HOSTNAME",rows+["HOSTNAME=fixture-pod"]*2),("DUPLICATE_SECURITY_FLAG",rows+["HANI_SECOND_TERM_RECORDS="+x["HANI_SECOND_TERM_RECORDS"]]),("EXTRA_VALUE",rows+["UNREVIEWED=1"]),("MISSING_HOSTNAME",[r for r in rows if not r.startswith("HOSTNAME=")])]:
    try:m["verify_started"](vals,x)
    except ValueError:print("PASS_REJECT_"+label)
    else:raise AssertionError(label)
print("PASS_ACTIVATION_PLAN_FIXTURES_ONLY")
