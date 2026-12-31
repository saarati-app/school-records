"""Local V5 acceptance only. No network, no production accounts."""
import base64, hashlib, hmac, importlib.util, io, json, os, re, sqlite3, sys
from pathlib import Path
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

def local_token_store(database):
    database.execute("CREATE TABLE IF NOT EXISTS local_key(id INTEGER PRIMARY KEY CHECK(id=1), secret BLOB NOT NULL)")
    database.execute("CREATE TABLE IF NOT EXISTS codes(code INTEGER PRIMARY KEY AUTOINCREMENT, tag TEXT UNIQUE NOT NULL)")
    database.execute("CREATE TABLE IF NOT EXISTS pairs(receipt TEXT PRIMARY KEY, attendance BLOB NOT NULL, permissions BLOB NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP)")
    database.execute("INSERT OR IGNORE INTO local_key VALUES(1,?)",(os.urandom(32),))
    secret=database.execute("SELECT secret FROM local_key WHERE id=1").fetchone()[0]
    def token(kind,value):
        return hmac.new(secret,(kind+":"+value).encode(),hashlib.sha256).hexdigest()
    def code_for(identity):
        if not isinstance(identity,str) or not re.fullmatch(r"TEST[-_A-Za-z0-9]{1,60}", identity):
            raise ValueError("Synthetic identity required")
        tag=token("teacher",identity)
        found=database.execute("SELECT code FROM codes WHERE tag=?",(tag,)).fetchone()
        return found[0] if found else database.execute("INSERT INTO codes(tag) VALUES(?)",(tag,)).lastrowid
    return token,code_for

def reserve(payload,directory):
    # This is a local-only, verified roster provisioning command. It does not
    # accept names or real staff identifiers, create an attendance record or send data.
    identities=payload.get("identities")
    if not isinstance(identities,list) or not identities or len(identities)>1000 or len(set(identities))!=len(identities):
        raise ValueError("Unique synthetic identities required")
    os.umask(0o077)
    with sqlite3.connect(directory/"pairs.sqlite3",timeout=8) as database:
        database.execute("BEGIN IMMEDIATE")
        token,code_for=local_token_store(database)
        return {"codes":[code_for(identity) for identity in identities],"registry":token("registry","v1")}

def receive(payload, directory):
    os.umask(0o077)
    database = sqlite3.connect(directory / "pairs.sqlite3", timeout=8)
    try:
        database.execute("BEGIN IMMEDIATE")
        token,code_for=local_token_store(database)
        class Codes(dict):
            def __contains__(self, identity):
                # Never process real staff records in this acceptance environment.
                if not re.fullmatch(r"TEST[-_A-Za-z0-9]{1,60}", identity):
                    return False
                if not dict.__contains__(self, identity):
                    self[identity] = code_for(identity)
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
                    if r["type"] not in ("شخصي","مهمة عمل","طبي"):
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
            database.execute("INSERT INTO pairs(receipt,attendance,permissions) VALUES(?,?,?)",
                (digest,workbook("attendance",files["attendance"]),workbook("permissions",files["permissions"],file_columns["permissions"])))
        database.commit()
        days = [r[1] for r in files["attendance"]]
        return {"id":digest,"duplicate":duplicate,"files":2,"from":min(days),"to":max(days),"state":"pending-review"}
    finally:
        database.close()

def read_pair(receipt, directory):
    """Read only the sanitized workbooks; no identities, key or original file access."""
    if not re.fullmatch(r"[a-f0-9]{64}",receipt):
        raise ValueError("Invalid receipt")
    dbpath = directory / "pairs.sqlite3"
    if not dbpath.is_file() or dbpath.is_symlink():
        raise ValueError("Receipt unavailable")
    with sqlite3.connect(dbpath.as_uri()+"?mode=ro", uri=True) as db:
        pair = db.execute("SELECT attendance,permissions FROM pairs WHERE receipt=?",(receipt,)).fetchone()
    if not pair:
        raise ValueError("Unknown receipt")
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
        canonical[kind] = rows[1:]
        out[kind] = [dict(zip(header,row)) for row in rows[1:]]
    digest = hashlib.sha256(json.dumps(canonical,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    if not hmac.compare_digest(digest,receipt):
        raise ValueError("Stored receipt mismatch")
    days = [r["day"] for r in out["attendance"]]
    return {**out,"id":receipt,"from":min(days),"to":max(days),
        "attendanceDigest":hashlib.sha256(pair[0]).hexdigest(),
        "permissionDigest":hashlib.sha256(pair[1]).hexdigest()}

if __name__=="__main__":
    payload=json.load(sys.stdin)
    directory=Path(sys.argv[1])
    print(json.dumps(read_pair(payload["receipt"],directory) if sys.argv[2:]==["read"] else reserve(payload,directory) if sys.argv[2:]==["reserve"] else receive(payload,directory)))
