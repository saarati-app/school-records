"""Local V5 acceptance only. No network, no production accounts."""
import base64, hashlib, hmac, importlib.util, io, json, os, re, sqlite3, sys
from pathlib import Path
from openpyxl import Workbook

spec = importlib.util.spec_from_file_location("decoder", Path(__file__).with_name("xlsx-preview.py"))
decoder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(decoder)
columns = {
    "attendance": ["teacher","day","state","arrival","departure"],
    "permissions": ["teacher","day","requestId","status","type","from","to"],
}

def workbook(kind, rows):
    out = io.BytesIO()
    book = Workbook(write_only=True)
    sheet = book.create_sheet(kind)
    sheet.append(columns[kind])
    for row in rows:
        sheet.append(list(row))
    book.save(out)
    return out.getvalue()

def receive(payload, directory):
    os.umask(0o077)
    database = sqlite3.connect(directory / "pairs.sqlite3", timeout=8)
    try:
        database.execute("BEGIN IMMEDIATE")
        database.execute("CREATE TABLE IF NOT EXISTS local_key(id INTEGER PRIMARY KEY CHECK(id=1), secret BLOB NOT NULL)")
        database.execute("CREATE TABLE IF NOT EXISTS codes(code INTEGER PRIMARY KEY AUTOINCREMENT, tag TEXT UNIQUE NOT NULL)")
        database.execute("CREATE TABLE IF NOT EXISTS pairs(receipt TEXT PRIMARY KEY, attendance BLOB NOT NULL, permissions BLOB NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP)")
        database.execute("INSERT OR IGNORE INTO local_key VALUES(1,?)",(os.urandom(32),))
        secret = database.execute("SELECT secret FROM local_key WHERE id=1").fetchone()[0]
        def token(kind, value):
            return hmac.new(secret, (kind+":"+value).encode(), hashlib.sha256).hexdigest()
        class Codes(dict):
            def __contains__(self, identity):
                # Never process real staff records in this acceptance environment.
                if not re.fullmatch(r"TEST[-_A-Za-z0-9]{1,60}", identity):
                    return False
                if not dict.__contains__(self, identity):
                    tag = token("teacher",identity)
                    found = database.execute("SELECT code FROM codes WHERE tag=?",(tag,)).fetchone()
                    self[identity] = found[0] if found else database.execute("INSERT INTO codes(tag) VALUES(?)",(tag,)).lastrowid
                return True
        mapping = Codes()
        files = {}
        staff = set()
        for kind in columns:
            content = base64.b64decode(payload[kind],validate=True)
            decoded = decoder.decode(io.BytesIO(content),kind,mapping)
            if decoded["issues"]:
                raise ValueError("Incomplete")
            rows = {}
            for r in decoded["records"]:
                if "from" in payload and not payload["from"]<=r["day"]<=payload["to"]:
                    raise ValueError("Wrong period")
                key = (r["teacher"],r["day"])
                if kind=="attendance":
                    staff.add(r["teacher"])
                else:
                    if r["teacher"] not in staff:
                        raise ValueError("Unknown staff")
                    r["requestId"] = token("request",r["requestId"])
                    key += (r["requestId"],)
                    if r["type"] not in ("شخصي","مهمة عمل","طبي"):
                        r["type"]="أخرى"
                value = tuple(r[c] for c in columns[kind])
                if key in rows and rows[key]!=value:
                    raise ValueError("Conflicting data")
                rows[key] = value
            files[kind] = sorted(rows.values())
        if not staff:
            raise ValueError("Missing attendance")
        digest = hashlib.sha256(json.dumps(files,sort_keys=True,separators=(',',':')).encode()).hexdigest()
        duplicate = bool(database.execute("SELECT 1 FROM pairs WHERE receipt=?",(digest,)).fetchone())
        if not duplicate:
            database.execute("INSERT INTO pairs(receipt,attendance,permissions) VALUES(?,?,?)",
                (digest,workbook("attendance",files["attendance"]),workbook("permissions",files["permissions"])))
        database.commit()
        return {"id":digest,"duplicate":duplicate,"files":2}
    finally:
        database.close()

if __name__=="__main__":
    print(json.dumps(receive(json.load(sys.stdin),Path(sys.argv[1]))))
