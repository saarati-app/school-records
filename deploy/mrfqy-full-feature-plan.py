#!/usr/bin/env python3
"""One-shot, reviewed synthetic staging migration plan. No host actions."""
import argparse, datetime as dt, hashlib, json, os, pathlib, re, stat, sys
LIVE = "b6662d85863906df308aecfb652f242a6b552182"
PARENT = "4c9fae636868209d0f3f1a7a2f24432923a70812"
PARENT_TREE = "d9cb17666a617b8e921f998c0cd71add2f3fb4ae"
BASELINE_SHA = "cd82101c8a2deb361a546a2981c2566a415aa96ba98dc3dc523b6533e4f2417b"
BASE_TABLE_SHA = "51db1814756e3458dfdb08b26cd5b8944b54649acd6734c6e3f5f5f5212091fa"
AUTHORITY_LIST_SHA = "2a29c7a310dc839e4b2d624f6de1dfc1f74f1c7dfcff7b6990ab6849a61fafc3"
AUTHORITY_MARKER_SHA = "ef3630f8b42a8e58dbab730cd8f8bf54a39077e9b903bae865a8dac59db463e2"
MIGRATIONS = [
    ("school-calendar.sql", "02cb628011202410c816f90c4e08678f8cead4de22c58790c44dcfe596284376", 55,
     ("hani_school_calendar_events", "hani_school_calendar_files", "hani_school_calendar_audit", "hani_school_calendar_deferrals"),
     ["GRANT SELECT,INSERT ON public.hani_school_calendar_events,public.hani_school_calendar_deferrals TO hani",
      "GRANT UPDATE(state,revision) ON public.hani_school_calendar_events TO hani",
      "GRANT UPDATE(event_id,effective_due,effective_year,effective_semester,effective_term_revision,rule_digest,snapshot,revoked,history) ON public.hani_school_calendar_deferrals TO hani",
      "GRANT SELECT,INSERT ON public.hani_school_calendar_files,public.hani_school_calendar_audit TO hani"]),
    ("administration-requests.sql", "5dec8123633f26965d9c49b764b5128b0ff5a48665f98445e2c84bba8fa28142", 56, ("hani_administration_request_files",),
     ["GRANT SELECT,INSERT ON public.hani_administration_request_files TO hani", "GRANT UPDATE(display_name,revision) ON public.hani_administration_request_files TO hani"]),
    ("portfolio-evidence-choices.sql", "881797be2bb710506d71e477bf63fa1b962209659aaaf50be18609e88483558c", 58,
     ("hani_portfolio_evidence_choices", "hani_portfolio_evidence_choice_audit"),
     ["GRANT SELECT,INSERT ON public.hani_portfolio_evidence_choices TO hani", "GRANT UPDATE(action,pages,changed_at) ON public.hani_portfolio_evidence_choices TO hani", "GRANT INSERT ON public.hani_portfolio_evidence_choice_audit TO hani", "GRANT USAGE ON SEQUENCE public.hani_portfolio_evidence_choice_audit_id_seq TO hani"])
]
BASE_TABLES = (
    "hani_absence_replies", "hani_absence_reply_files", "hani_academic_object_scope", "hani_academic_terms",
    "hani_account_recovery_codes", "hani_account_recovery_rate", "hani_authority_reviews", "hani_class_timetable",
    "hani_director_portfolio_evidence", "hani_document_numbers", "hani_hodoor_import_audit", "hani_hodoor_observations",
    "hani_hodoor_provenance", "hani_legacy_stage", "hani_legacy_stage_history", "hani_manager_identity",
    "hani_message_attachments", "hani_notification_receipts", "hani_official_identity_migration",
    "hani_project_owner_grant", "hani_push_devices", "hani_push_keys", "hani_school_authority_grants", "hani_school_notices",
    "hani_sign_accounts", "hani_sign_audit", "hani_sign_credentials", "hani_sign_parent_links", "hani_sign_pdf_archive",
    "hani_sign_receipts", "hani_sign_records", "hani_sign_sessions", "hani_sign_supervisor_reviews", "hani_staff_account_bindings",
    "hani_staff_evidence", "hani_staff_evidence_audit", "hani_staff_ledger", "hani_student_audit", "hani_student_day_archive",
    "hani_student_days", "hani_student_events", "hani_student_messages", "hani_student_official_identity",
    "hani_student_official_identity_audit", "hani_student_period_alerts", "hani_student_period_replay", "hani_student_period_work",
    "hani_student_profiles", "hani_teacher_official_identity", "hani_teacher_official_identity_audit", "hani_teacher_portfolio_evidence"
)
TOKEN = "MIGRATE_REVIEWED_SYNTHETIC_FULL_FEATURES_V1"
FLAG_VALUES = {
    "HANI_SECOND_TERM_PORTFOLIO": "ENABLE_REVIEWED_SECOND_TERM_PORTFOLIO_V1",
    "HANI_SUPERVISOR_STAFF_OVERVIEW": "ENABLE_REVIEWED_SUPERVISOR_STAFF_OVERVIEW_V1",
    "HANI_SUPERVISOR_DAY_AGGREGATE": "ENABLE_REVIEWED_SUPERVISOR_AGGREGATE_V1",
}
OFF_FLAGS = ["HANI_SECOND_TERM_RECORDS", "HANI_SCHOOL_CALENDAR", "HANI_ADMINISTRATION_REQUESTS", "HANI_PORTFOLIO_EVIDENCE_SELECTION"]
def require(ok):
    if not ok: raise ValueError("Reviewed migration preflight refused")
def sha(data): return hashlib.sha256(data).hexdigest()
def file_sha(p):
    h=hashlib.sha256()
    with p.open("rb") as f:
        for data in iter(lambda:f.read(1024*1024),b""):h.update(data)
    return h.hexdigest()
def source_file(root,relative):
    p=root / relative
    require(p.is_file() and not p.is_symlink() and p.resolve() == p)
    return p
def read_digest_file(p):
    rows={}
    for line in p.read_text().splitlines():
        m=re.fullmatch(r"([a-f0-9]{64})  \./([A-Za-z0-9_/-]+\.sql)",line)
        require(m and m[2] not in rows)
        rows[m[2]]=m[1]
    return rows
def phase_tables(i):
    require(i in (51,55,56,58)); rows=list(BASE_TABLES)
    for _,_,count,names,_ in MIGRATIONS:
        if i>=count: rows.extend(names)
    require(len(rows)==i and len(set(rows))==i)
    return sorted(rows)
def require_phase(path,phase):
    data=path.read_text().splitlines()
    require(data==phase_tables(phase))
def authority_check(root):
    updater=source_file(root,"deploy/mrfqy-staging-update.sh").read_text()
    found=re.search(r"authority_operational_files=\(\n(.*?)\n  \)",updater,re.S)
    require(found is not None)
    files=found.group(1).split()
    require(len(files)==37 and len(set(files))==37 and sha("\n".join(files).encode())==AUTHORITY_LIST_SHA)
    digest=sha("".join(file_sha(source_file(root,f))+"  "+f+"\n" for f in files).encode())
    require(digest==AUTHORITY_MARKER_SHA)
    require(source_file(root,"deploy/school-authority-operational.txt").read_text()=="SYNTHETIC_SCHOOL_AUTHORITY_OPERATIONAL_V1 "+digest+"\n")
def source_plan(root,old_path,new_path,live,parent,tree,release,explicit):
    require(live==LIVE and parent==PARENT and tree==PARENT_TREE and re.fullmatch(r"[a-f0-9]{40}",release or "") and explicit==release and release!=live and release!=parent)
    p=source_file(root,"deploy/school-full-feature-baseline.json");require(file_sha(p)==BASELINE_SHA)
    base=json.loads(p.read_text())["sql"];require(len(base)==25)
    require(read_digest_file(old_path)==base)
    exact={**base,**{f:h for f,h,_,_,_ in MIGRATIONS}}
    require(read_digest_file(new_path)==exact)
    files={p.relative_to(root/"server-development").as_posix():file_sha(p) for p in (root/"server-development").rglob("*.sql") if p.is_file() and not p.is_symlink()}
    require(files==exact)
    require(sha(("\n".join(BASE_TABLES)+"\n").encode())==BASE_TABLE_SHA)
    authority_check(root)
    # Remove only the three reviewed new lines after checking the entire sets.
    return "".join(line+"\n" for line in new_path.read_text().splitlines() if line.split("  ./",1)[1] not in {m[0] for m in MIGRATIONS})
def private_file(value):
    p=pathlib.Path(value)
    require(p.is_absolute() and p.resolve()==p and p.is_file() and not p.is_symlink())
    st=p.stat(); require(st.st_uid==os.getuid() and stat.S_IMODE(st.st_mode)&0o077==0 and st.st_size>0)
    return p
def backup_evidence(receipt,archive,expected):
    rp=private_file(receipt);ap=private_file(archive);require(rp.stat().st_size<=16384 and ap.stat().st_size>1024)
    r=json.loads(rp.read_text())
    require(set(r)=={"format","source_release","source_database","archive_sha256","verified_external_storage","independent_restore_verified","verified_at_utc","operator_reference","restored_table_sha256"})
    require(r["format"]=="HANI_EXTERNAL_BACKUP_PROOF_V1" and r["source_release"]==LIVE and r["source_database"]=="hani_acceptance")
    require(r["verified_external_storage"] is True and r["independent_restore_verified"] is True and r["archive_sha256"]==expected and re.fullmatch(r"[a-f0-9]{64}",expected or ""))
    require(isinstance(r["operator_reference"],str) and re.fullmatch(r"[A-Za-z0-9_-]{8,128}",r["operator_reference"]))
    require(isinstance(r["verified_at_utc"],str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z",r["verified_at_utc"]))
    age=dt.datetime.now(dt.timezone.utc)-dt.datetime.fromisoformat(r["verified_at_utc"].replace("Z","+00:00"))
    require(dt.timedelta(minutes=-1)<=age<=dt.timedelta(hours=48))
    require(isinstance(r["restored_table_sha256"],dict) and set(r["restored_table_sha256"])==set(BASE_TABLES))
    require(all(isinstance(v,str) and re.fullmatch(r"[a-f0-9]{64}",v) for v in r["restored_table_sha256"].values()))
    require(file_sha(ap)==expected)
    return r
def match_external(receipt,archive,expected,work):
    r=backup_evidence(receipt,archive,expected)
    # Never execute a provider/user-supplied dump using the live cluster's
    # privileged postgres role. Compare the independently restored receipt
    # digests against the actual frozen database's stock digest stream.
    for tbl in BASE_TABLES:
        require((work / ("hani_acceptance."+tbl)).read_text()==r["restored_table_sha256"][tbl]+"\n")
def flags_env(lines):
    data={}
    keys=set(FLAG_VALUES)|set(OFF_FLAGS)|{"HANI_GRADE_ONLY_SCHOOL"}
    for line in lines.splitlines():
        name,_,value=line.partition("=")
        if name not in keys: continue
        require(name not in data);data[name]=value
    require(data.get("HANI_SECOND_TERM_PORTFOLIO")==FLAG_VALUES["HANI_SECOND_TERM_PORTFOLIO"])
    # Never broaden term scope or activate new authoring in the migration stage.
    require(all(not data.get(k) for k in OFF_FLAGS))
    require(data.get("HANI_GRADE_ONLY_SCHOOL")=="hani-acceptance-synthetic")
    for k,v in FLAG_VALUES.items(): require(data.get(k,"") in ("",v))
    return [f"{k}={data.get(k,'')}" for k in FLAG_VALUES]+[f"{k}=" for k in OFF_FLAGS]+["HANI_FULL_FEATURE_PREPARE_ONLY=VERIFY_EXACT_SYNTHETIC_FULL_FEATURES_V1"]
def table_sql(names):
    vals=",".join("'"+x+"'" for x in names)
    return f"""DO $hani_phase$ BEGIN
 IF (SELECT array_agg(tablename::text ORDER BY tablename) FROM pg_tables WHERE schemaname='public') IS DISTINCT FROM ARRAY[{vals}]::text[] THEN RAISE EXCEPTION 'Reviewed table set mismatch'; END IF;
END $hani_phase$;\n"""
RUNTIME_UPDATES = {
 "hani_school_calendar_events": ("state","revision"),
 "hani_school_calendar_deferrals": ("event_id","effective_due","effective_year","effective_semester","effective_term_revision","rule_digest","snapshot","revoked","history"),
 "hani_school_calendar_files": (),
 "hani_school_calendar_audit": (),
 "hani_administration_request_files": ("display_name","revision"),
 "hani_portfolio_evidence_choices": ("action","pages","changed_at"),
 "hani_portfolio_evidence_choice_audit": (),
}
def private_grant_sql(t):
    updates=RUNTIME_UPDATES[t]
    read=t!="hani_portfolio_evidence_choice_audit"
    allowed="ARRAY["+",".join("'"+x+"'" for x in updates)+"]::text[]" if updates else "ARRAY[]::text[]"
    readval="true" if read else "false"
    return f"""DO $hani_acl$ BEGIN
 IF current_user='hani'
 OR (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid='public.{t}'::regclass) IS DISTINCT FROM current_user
 OR has_table_privilege('hani','public.{t}','SELECT') IS DISTINCT FROM {readval}
 OR NOT has_table_privilege('hani','public.{t}','INSERT')
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p(priv) WHERE has_table_privilege('hani','public.{t}',priv))
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p(priv) WHERE has_table_privilege('hani','public.{t}',priv||' WITH GRANT OPTION'))
 OR EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid='public.{t}'::regclass AND a.attnum>0 AND NOT a.attisdropped AND
 (has_column_privilege('hani',a.attrelid,a.attnum,'UPDATE') IS DISTINCT FROM (a.attname::text=ANY({allowed}))
 OR has_column_privilege('hani',a.attrelid,a.attnum,'SELECT') IS DISTINCT FROM {readval}
 OR NOT has_column_privilege('hani',a.attrelid,a.attnum,'INSERT')
 OR has_column_privilege('hani',a.attrelid,a.attnum,'REFERENCES')
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['SELECT','INSERT','UPDATE','REFERENCES']) z(priv) WHERE has_column_privilege('hani',a.attrelid,a.attnum,z.priv||' WITH GRANT OPTION'))))
 THEN RAISE EXCEPTION 'Reviewed new feature privilege boundary mismatch'; END IF;
END $hani_acl$;\n"""
def sql_plan(root):
    out=["SET LOCAL lock_timeout='8s'; SET LOCAL statement_timeout='60s';\n",table_sql(phase_tables(51))]
    out.append("DO $hani_scope$ BEGIN IF NOT EXISTS (SELECT 1 FROM public.hani_sign_accounts) OR EXISTS (SELECT 1 FROM public.hani_sign_accounts WHERE school<>'hani-acceptance-synthetic') THEN RAISE EXCEPTION 'Synthetic-only data required'; END IF; IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='hani' AND (rolsuper OR rolcreatedb OR rolcreaterole)) OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='hani') THEN RAISE EXCEPTION 'Unexpected runtime role'; END IF; END $hani_scope$;\n")
    for file,digest,phase,names,grants in MIGRATIONS:
        p=source_file(root,"server-development/"+file);require(file_sha(p)==digest)
        out.append(p.read_text()+"\n");out.extend(g+";\n" for g in grants)
        out.append(table_sql(phase_tables(phase)))
        for t in names:
            out.append(f"DO $hani_empty$ BEGIN IF EXISTS(SELECT 1 FROM public.{t}) THEN RAISE EXCEPTION 'New feature table already contains data'; END IF; END $hani_empty$;\n")
            out.append(private_grant_sql(t))
        if phase==58:
            out.append("""DO $hani_seq$ BEGIN IF NOT has_sequence_privilege('hani','public.hani_portfolio_evidence_choice_audit_id_seq','USAGE') OR has_sequence_privilege('hani','public.hani_portfolio_evidence_choice_audit_id_seq','USAGE WITH GRANT OPTION') OR has_sequence_privilege('hani','public.hani_portfolio_evidence_choice_audit_id_seq','UPDATE') OR has_sequence_privilege('hani','public.hani_portfolio_evidence_choice_audit_id_seq','SELECT') THEN RAISE EXCEPTION 'Reviewed audit sequence privileges mismatch'; END IF; END $hani_seq$;\n""")
    # The stock psql invocation wraps this entire plan in a single transaction.
    # Effective grants are checked *again* by the actual runtime readiness code.
    return "".join(out)
def main():
    p=argparse.ArgumentParser();sub=p.add_subparsers(dest="command",required=True)
    a=sub.add_parser("plan");a.add_argument("root");a.add_argument("old");a.add_argument("new");a.add_argument("live");a.add_argument("parent");a.add_argument("tree");a.add_argument("release");a.add_argument("expected");a.add_argument("filtered");a.add_argument("sql")
    b=sub.add_parser("backup");b.add_argument("receipt");b.add_argument("archive");b.add_argument("sha")
    e=sub.add_parser("external-match");e.add_argument("receipt");e.add_argument("archive");e.add_argument("sha");e.add_argument("work")
    f=sub.add_parser("flags")
    t=sub.add_parser("phase");t.add_argument("file");t.add_argument("count",type=int)
    args=p.parse_args()
    try:
        if args.command=="plan":
            root=pathlib.Path(args.root).resolve();clean=source_plan(root,pathlib.Path(args.old),pathlib.Path(args.new),args.live,args.parent,args.tree,args.release,args.expected)
            sql=sql_plan(root)
            pathlib.Path(args.filtered).write_text(clean);pathlib.Path(args.sql).write_text(sql)
        elif args.command=="backup": backup_evidence(args.receipt,args.archive,args.sha)
        elif args.command=="external-match": match_external(args.receipt,args.archive,args.sha,pathlib.Path(args.work))
        elif args.command=="flags": print("\n".join(flags_env(sys.stdin.read())))
        else:require_phase(pathlib.Path(args.file),args.count)
    except (ValueError,KeyError,TypeError,OSError,UnicodeError):
        print("Reviewed synthetic full-feature preflight refused; no diagnostic credentials or row data emitted.",file=sys.stderr);sys.exit(8)
if __name__=="__main__":main()
