"""Local V5 acceptance only. No network, no production accounts."""
import base64, hashlib, hmac, importlib.util, io, json, os, re, sqlite3, stat, sys
from pathlib import Path
from contextlib import closing
from openpyxl import Workbook, load_workbook

spec = importlib.util.spec_from_file_location("decoder", Path(__file__).with_name("xlsx-preview.py"))
decoder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(decoder)
columns = {
    "attendance": ["teacher","day","state","arrival","departure"],
    "permissions": ["teacher","day","requestId","status","type","from","to"],
}

extra_permission_columns = ['scope','originFromDay','originToDay','originFromClock','originToClock']

def workbook(kind, rows, header=None):
    out = io.BytesIO()
    book = Workbook(write_only=True)
    sheet = book.create_sheet(kind)
    sheet.append(header or columns[kind])
    for row in rows:
        sheet.append(list(row))
    book.save(out)
    return out.getvalue()

def protected_location(directory):
    # Windows reparse-point/junction checks, including an existing database.
    if not directory.is_dir() or directory.is_symlink() or getattr(directory.lstat(),"st_file_attributes",0)&getattr(stat,"FILE_ATTRIBUTE_REPARSE_POINT",0x400):
        raise ValueError("Invalid protected local directory")
    db=directory/"pairs.sqlite3"
    if db.is_symlink() or db.exists() and (not db.is_file() or getattr(db.lstat(),"st_file_attributes",0)&getattr(stat,"FILE_ATTRIBUTE_REPARSE_POINT",0x400)):
        raise ValueError("Invalid protected local registry")

def get_protection(protection):
    if protection is not None:
        return protection
    spec=importlib.util.spec_from_file_location("dpapi",Path(__file__).with_name("windows-protected-key.py"))
    module=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

def local_token_store(database, approved=False, protection=None):
    database.execute("CREATE TABLE IF NOT EXISTS local_key(id INTEGER PRIMARY KEY CHECK(id=1), secret BLOB NOT NULL)")
    database.execute("CREATE TABLE IF NOT EXISTS codes(code INTEGER PRIMARY KEY AUTOINCREMENT, tag TEXT UNIQUE NOT NULL)")
    database.execute("CREATE TABLE IF NOT EXISTS pairs(receipt TEXT PRIMARY KEY, attendance BLOB NOT NULL, permissions BLOB NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP)")
    database.execute("CREATE TABLE IF NOT EXISTS registry_gate(id INTEGER PRIMARY KEY CHECK(id=1), mode TEXT NOT NULL)")
    expected="approved-dpapi" if approved else "synthetic"
    state=database.execute("SELECT mode FROM registry_gate WHERE id=1").fetchone()
    prior=database.execute("SELECT secret FROM local_key WHERE id=1").fetchone()
    if state and state[0]!=expected or approved and not state and prior:
        raise ValueError("Registry mode mismatch; never reuse an acceptance key")
    if approved:
        protection=get_protection(protection)
        database.execute("CREATE TABLE IF NOT EXISTS local_bindings(code INTEGER PRIMARY KEY REFERENCES codes(code), account TEXT UNIQUE NOT NULL, kind TEXT NOT NULL DEFAULT 'teacher' CHECK(kind IN ('teacher','manager-self')))")
        if "kind" not in {row[1] for row in database.execute("PRAGMA table_info(local_bindings)")}:
            database.execute("ALTER TABLE local_bindings ADD COLUMN kind TEXT NOT NULL DEFAULT 'teacher' CHECK(kind IN ('teacher','manager-self'))")
    if not prior:
        secret=os.urandom(32)
        sealed=protection.seal(secret) if approved else secret
        if approved and (not sealed or hmac.compare_digest(secret,sealed)):
            raise ValueError("Registry key protection failed")
        database.execute("INSERT INTO local_key VALUES(1,?)",(sealed,))
    else:
        secret=protection.unseal(prior[0]) if approved else prior[0]
    if len(secret)!=32:
        raise ValueError("Invalid registry key")
    database.execute("INSERT OR IGNORE INTO registry_gate VALUES(1,?)",(expected,))
    def token(kind,value):
        return hmac.new(secret,(kind+":"+value).encode(),hashlib.sha256).hexdigest()
    def code_for(identity, allow_create=False):
        pattern=r"[0-9]{10}" if approved else r"TEST[-_A-Za-z0-9]{1,60}"
        if not isinstance(identity,str) or not re.fullmatch(pattern,identity):
            if approved: return None
            raise ValueError("Synthetic identity required")
        tag=token("teacher",identity)
        found=database.execute("SELECT code FROM codes WHERE tag=?",(tag,)).fetchone()
        if found:
            return found[0]
        if approved and not allow_create:
            return None
        return database.execute("INSERT INTO codes(tag) VALUES(?)",(tag,)).lastrowid
    return token,code_for

def reserve(payload,directory,approved=False,protection=None):
    # The approved registry is provisioned by a verified local roster action.
    # Identity strings never leave this call or appear in its output.
    if approved:
        protected_location(directory)
        entries=payload.get("bindings")
        if set(payload)!={"bindings"} or not isinstance(entries,list) or not entries or len(entries)>1000:
            raise ValueError("Verified local bindings required")
        if any(not isinstance(r,dict) or (set(r) not in ({"identity","account"},{"identity","account","kind"}) or "kind" in r and r["kind"]!="manager-self") or not isinstance(r["identity"],str) or not re.fullmatch(r"[0-9]{10}",r["identity"]) or not isinstance(r["account"],str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,120}",r["account"]) or re.fullmatch(r"[0-9]{10}",r["account"]) for r in entries):
            raise ValueError("Invalid verified local binding")
        if sum(r.get("kind")=="manager-self" for r in entries)>1 or len(set(r["identity"] for r in entries))!=len(entries) or len(set(r["account"] for r in entries))!=len(entries):
            raise ValueError("Unique verified roster required")
    else:
        identities=payload.get("identities")
        if not isinstance(identities,list) or not identities or len(identities)>1000 or len(set(identities))!=len(identities):
            raise ValueError("Unique synthetic identities required")
    os.umask(0o077)
    with closing(sqlite3.connect(directory/"pairs.sqlite3",timeout=8)) as database, database:
        database.execute("BEGIN IMMEDIATE")
        token,code_for=local_token_store(database,approved,protection)
        if not approved:
            return {"codes":[code_for(identity) for identity in identities],"registry":token("registry","v1")}
        for entry in entries:
            code=code_for(entry["identity"],True)
            kind=entry.get("kind","teacher")
            previous=database.execute("SELECT account,kind FROM local_bindings WHERE code=?",(code,)).fetchone()
            if kind=="manager-self" and database.execute("SELECT 1 FROM local_bindings WHERE kind='manager-self' AND code<>?",(code,)).fetchone():
                raise ValueError("Only one manager self binding")
            other=database.execute("SELECT code FROM local_bindings WHERE account=?",(entry["account"],)).fetchone()
            if previous and previous!=(entry["account"],kind) or other and other[0]!=code:
                raise ValueError("Existing verified numbered binding conflict")
            database.execute("INSERT OR IGNORE INTO local_bindings(code,account,kind) VALUES(?,?,?)",(code,entry["account"],kind))
        return {"bindings":[{"code":code,"account":account,**({"kind":kind} if kind=="manager-self" else {})} for code,account,kind in database.execute("SELECT code,account,kind FROM local_bindings ORDER BY code")],"registry":token("registry","v1")}

def receive(payload, directory, approved=False, protection=None):
    if approved: protected_location(directory)
    os.umask(0o077)
    database = sqlite3.connect(directory / "pairs.sqlite3", timeout=8)
    try:
        database.execute("BEGIN IMMEDIATE")
        token,code_for=local_token_store(database,approved,protection)
        class Codes(dict):
            def __contains__(self, identity):
                if not approved and not re.fullmatch(r"TEST[-_A-Za-z0-9]{1,60}",identity):
                    return False
                if not dict.__contains__(self,identity):
                    code=code_for(identity)
                    if code is None or approved and not database.execute("SELECT 1 FROM local_bindings WHERE code=?",(code,)).fetchone():
                        return False
                    self[identity]=code
                return True
        mapping = Codes()
        files = {}
        file_columns = dict(columns)
        staff = set()
        attendance_days = set()
        if ("from" in payload) != ("to" in payload):
            raise ValueError("Incomplete period")
        if "from" in payload:
            start,end = decoder.date(payload["from"]),decoder.date(payload["to"])
            if start>end or (end-start).days>366:
                raise ValueError("Invalid period")
        for kind in columns:
            content = base64.b64decode(payload[kind],validate=True)
            decoded = decoder.decode(io.BytesIO(content),kind,mapping)
            if decoded["issues"]:
                raise ValueError("Incomplete")
            rows = {}
            if kind=="permissions" and any(r.get("scope") for r in decoded["records"]):
                file_columns[kind]=columns[kind]+extra_permission_columns
            attendance_dates=[d for _,d in attendance_days]
            active_start=min(attendance_dates) if attendance_dates else None
            active_end=max(attendance_dates) if attendance_dates else None
            dropped_ranges=set()
            kept_ranges=set()
            for r in decoded["records"]:
                if kind=="permissions" and r.get("scope"):
                    if r["teacher"] not in staff:
                        raise ValueError("Unknown staff")
                    if not active_start<=r["day"]<=active_end or "from" in payload and not payload["from"]<=r["day"]<=payload["to"]:
                        dropped_ranges.add((r["teacher"],r["requestId"]))
                        continue
                    kept_ranges.add((r["teacher"],r["requestId"]))
                if "from" in payload and not payload["from"]<=r["day"]<=payload["to"]:
                    raise ValueError("Wrong period")
                key = (r["teacher"],r["day"])
                if kind=="attendance":
                    staff.add(r["teacher"])
                    attendance_days.add((r["teacher"],r["day"]))
                else:
                    if not r.get("scope") and (r["teacher"],r["day"]) not in attendance_days:
                        raise ValueError("Unknown staff")
                    r["requestId"] = token("request",r["requestId"])
                    key += (r["requestId"],)
                    if r["type"] not in (("شخصي","مهمة عمل") if approved else ("شخصي","مهمة عمل","طبي")):
                        r["type"]="أخرى"
                value = tuple(r.get(c) for c in file_columns[kind])
                if key in rows and rows[key]!=value:
                    raise ValueError("Conflicting data")
                rows[key] = value
            if dropped_ranges-kept_ranges:
                raise ValueError("Permission outside observed report")
            files[kind] = sorted(rows.values())
        if not staff:
            raise ValueError("Missing attendance")
        digest = hashlib.sha256(json.dumps(files,sort_keys=True,separators=(',',':')).encode()).hexdigest()
        duplicate = bool(database.execute("SELECT 1 FROM pairs WHERE receipt=?",(digest,)).fetchone())
        if not duplicate:
            a=workbook("attendance",files["attendance"])
            p=workbook("permissions",files["permissions"],file_columns["permissions"])
            if approved:
                privacy=get_protection(protection)
                a,p=privacy.seal(a),privacy.seal(p)
            database.execute("INSERT INTO pairs(receipt,attendance,permissions) VALUES(?,?,?)",(digest,a,p))
        database.commit()
        days = [r[1] for r in files["attendance"]]
        return {"id":digest,"duplicate":duplicate,"files":2,"from":min(days),"to":max(days),"state":"pending-review"}
    finally:
        database.close()

def read_pair(receipt, directory, approved=False, protection=None):
    """Read only the sanitized workbooks; no identities, key or original file access."""
    if approved: protected_location(directory)
    if not re.fullmatch(r"[a-f0-9]{64}",receipt):
        raise ValueError("Invalid receipt")
    dbpath = directory / "pairs.sqlite3"
    if not dbpath.is_file() or dbpath.is_symlink():
        raise ValueError("Receipt unavailable")
    with closing(sqlite3.connect(dbpath.as_uri()+"?mode=ro", uri=True)) as db:
        table=db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='registry_gate'").fetchone()
        marker=db.execute("SELECT mode FROM registry_gate WHERE id=1").fetchone() if table else None
        if approved and (not marker or marker[0]!="approved-dpapi") or not approved and marker and marker[0]!="synthetic":
            raise ValueError("Registry mode mismatch")
        pair = db.execute("SELECT attendance,permissions FROM pairs WHERE receipt=?",(receipt,)).fetchone()
    if not pair:
        raise ValueError("Unknown receipt")
    if approved:
        privacy=get_protection(protection)
        pair=tuple(privacy.unseal(content) for content in pair)
    out, canonical = {}, {}
    for kind, content in zip(columns,pair):
        book = load_workbook(io.BytesIO(content),read_only=True,data_only=False,keep_links=False)
        if book.sheetnames != [kind]:
            raise ValueError("Stored workbook type mismatch")
        rows = list(book.active.values)
        book.close()
        header=list(rows[0])
        if (header != columns[kind] and not (kind=="permissions" and header==columns[kind]+extra_permission_columns)) or len(rows)>20001:
            raise ValueError("Stored workbook schema mismatch")
        # openpyxl read-only iteration omits trailing blank cells in the
        # extended permissions sheet when a same-day permission shares a
        # workbook with a ranged/untimed permission. Restore only the known
        # optional fields, never invent missing required data.
        normalized = []
        for row in rows[1:]:
            if len(row) < len(columns[kind]) or len(row) > len(header):
                raise ValueError("Stored workbook row width mismatch")
            if len(row) != len(header):
                if kind != "permissions" or header != columns[kind]+extra_permission_columns:
                    raise ValueError("Stored workbook row width mismatch")
                row = tuple(row) + (None,)*(len(header)-len(row))
            normalized.append(row)
        canonical[kind] = normalized
        out[kind] = [dict(zip(header,row)) for row in normalized]
    digest = hashlib.sha256(json.dumps(canonical,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    if not hmac.compare_digest(digest,receipt):
        raise ValueError("Stored receipt mismatch")
    days = [r["day"] for r in out["attendance"]]
    return {**out,"id":receipt,"from":min(days),"to":max(days),
        "attendanceDigest":hashlib.sha256(pair[0]).hexdigest(),
        "permissionDigest":hashlib.sha256(pair[1]).hexdigest()}

def approved_secret(db,protection=None):
    marker=db.execute("SELECT mode FROM registry_gate WHERE id=1").fetchone()
    if not marker or marker[0]!="approved-dpapi":
        raise ValueError("Registry mode mismatch")
    sealed=db.execute("SELECT secret FROM local_key WHERE id=1").fetchone()
    if not sealed:
        raise ValueError("Protected registry unavailable")
    secret=get_protection(protection).unseal(sealed[0])
    if len(secret)!=32:
        raise ValueError("Invalid protected registry key")
    return secret

def approved_status(directory,protection=None):
    protected_location(directory)
    dbpath=directory/"pairs.sqlite3"
    if not dbpath.is_file() or dbpath.is_symlink():
        raise ValueError("Protected registry unavailable")
    with closing(sqlite3.connect(dbpath.as_uri()+"?mode=ro",uri=True)) as db:
        secret=approved_secret(db,protection)
        registry=hmac.new(secret,b"registry:v1",hashlib.sha256).hexdigest()
        if "kind" in {row[1] for row in db.execute("PRAGMA table_info(local_bindings)")}:
            bindings=[{"code":code,"account":account,**({"kind":kind} if kind=="manager-self" else {})} for code,account,kind in db.execute("SELECT code,account,kind FROM local_bindings ORDER BY code")]
        else:
            bindings=[{"code":code,"account":account} for code,account in db.execute("SELECT code,account FROM local_bindings ORDER BY code")]
        return {"registry":registry,"bindings":bindings}

def approved_reference(payload,directory,protection=None):
    # An opaque, reproducible token from a local reference only. Neither the
    # original label, ID nor evidence contents are retained or returned.
    protected_location(directory)
    reference=payload.get("reference")
    if set(payload)!={"reference"} or not isinstance(reference,str) or not reference.strip() or len(reference)>256:
        raise ValueError("Local reference required")
    dbpath=directory/"pairs.sqlite3"
    if not dbpath.is_file():raise ValueError("Protected registry unavailable")
    with closing(sqlite3.connect(dbpath.as_uri()+"?mode=ro",uri=True)) as db:
        secret=approved_secret(db,protection)
        token=hmac.new(secret,("evidence:"+reference.strip()).encode(),hashlib.sha256).hexdigest()
        return {"reference":token}

if __name__=="__main__":
    payload=json.load(sys.stdin)
    directory=Path(sys.argv[1])
    action=sys.argv[2:] or ["receive"]
    if action==["approved-reserve"]: result=reserve(payload,directory,True)
    elif action==["approved-receive"]: result=receive(payload,directory,True)
    elif action==["approved-read"]: result=read_pair(payload["receipt"],directory,True)
    elif action==["approved-status"]: result=approved_status(directory)
    elif action==["approved-reference"]: result=approved_reference(payload,directory)
    elif action==["read"]: result=read_pair(payload["receipt"],directory)
    elif action==["reserve"]: result=reserve(payload,directory)
    elif action==["receive"]: result=receive(payload,directory)
    else: raise ValueError("Unsupported local action")
    print(json.dumps(result))
