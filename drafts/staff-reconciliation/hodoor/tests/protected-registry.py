"""Fake workbook privacy and stable allocation fixture. Real DPAPI exercised only on Windows."""
import base64,importlib.util,io,json,sqlite3,sys,tempfile
from pathlib import Path
from contextlib import closing
from openpyxl import Workbook
root=Path(__file__).resolve().parents[1]/"server"
spec=importlib.util.spec_from_file_location("pair",root/"pair.py")
pair=importlib.util.module_from_spec(spec);spec.loader.exec_module(pair)
class FixtureProtection:
    # Test injection only: proves protection API invocation, not cryptography.
    @staticmethod
    def seal(x): return b"TEST-WRAPPED-"+bytes(b^0xAA for b in x)
    @staticmethod
    def unseal(x):
        assert x.startswith(b"TEST-WRAPPED-")
        return bytes(b^0xAA for b in x[13:])
def book(header,rows):
    out=io.BytesIO();wb=Workbook();sh=wb.active;sh.append(header)
    for row in rows:sh.append(row)
    wb.save(out);return base64.b64encode(out.getvalue()).decode()
def files(ids,typ="شخصي"):
    return {"attendance":book(["السجل المدني","الإسم","التاريخ","حالة التحضير","توقيت الحضور","توقيت الإنصراف"],[[id_,"اسم وهمي","2027-01-03","مكتمل","07:00","11:33"] for id_ in ids]),"permissions":book(["رقم الطلب","السجل المدني","اسم الموظف","حالة الطلب","نوع الطلب","من وقت","إلى وقت","من تاريخ","إلى تاريخ"],[["REQ-TEST",ids[0],"اسم وهمي","مقبول",typ,"06:45","07:00","2027-01-03","2027-01-03"]]),"from":"2027-01-03","to":"2027-01-03"}
def reject(fn):
    try:fn()
    except (ValueError,RuntimeError):return
    raise AssertionError("Expected refusal")
protect=None if sys.platform=="win32" else FixtureProtection
with tempfile.TemporaryDirectory() as d:
    directory=Path(d);a="0000000001";b="0000000002";c="0000000003"
    items=[{"identity":a,"account":"fixture-one"},{"identity":b,"account":"fixture-two"}]
    initial=pair.reserve({"bindings":items},directory,True,protect)
    assert initial["bindings"]==[{"code":1,"account":"fixture-one"},{"code":2,"account":"fixture-two"}]
    assert pair.approved_status(directory,protect)==initial
    assert pair.approved_reference({"reference":"REF-WITH-PRIVATE-MOCK"},directory,protect)==pair.approved_reference({"reference":"REF-WITH-PRIVATE-MOCK"},directory,protect)
    assert "REF-WITH-PRIVATE-MOCK" not in json.dumps(pair.approved_reference({"reference":"REF-WITH-PRIVATE-MOCK"},directory,protect))
    assert pair.reserve({"bindings":items[::-1]},directory,True,protect)==initial
    reject(lambda:pair.reserve({"bindings":[{"identity":a,"account":"fixture-other"}]},directory,True,protect))
    reject(lambda:pair.reserve({"bindings":[{"identity":c,"account":"fixture-two"}]},directory,True,protect))
    reject(lambda:pair.receive(files([c]),directory,True,protect))
    receipt=pair.receive(files([a,b],"طبي"),directory,True,protect)
    assert pair.receive(files([a,b],"طبي"),directory,True,protect)["duplicate"]
    sanitized=pair.read_pair(receipt["id"],directory,True,protect)
    assert [x["teacher"] for x in sanitized["attendance"]]==[1,2]
    assert sanitized["permissions"][0]["type"]=="أخرى"
    assert all(x not in json.dumps(sanitized,ensure_ascii=False) for x in [a,b,"REQ-TEST","اسم وهمي","طبي"])
    reject(lambda:pair.read_pair(receipt["id"],directory))
    reject(lambda:pair.reserve({"identities":["TEST-A"]},directory))
    final=pair.reserve({"bindings":[{"identity":c,"account":"fixture-three"}]},directory,True,protect)
    assert final["registry"]==initial["registry"]
    assert final["bindings"][-1]=={"code":3,"account":"fixture-three"}
    with closing(sqlite3.connect(directory/"pairs.sqlite3")) as db:
        key=db.execute("SELECT secret FROM local_key").fetchone()[0];assert len(key)>32
        for a_blob,p_blob in db.execute("SELECT attendance,permissions FROM pairs"):
            assert not a_blob.startswith(b"PK") and not p_blob.startswith(b"PK")
    raw=(directory/"pairs.sqlite3").read_bytes();assert all(x not in raw for x in [b"0000000001",b"0000000002",b"0000000003",b"REQ-TEST",b"REF-WITH-PRIVATE-MOCK"])
    if sys.platform!="win32":reject(lambda:pair.approved_status(directory))
with tempfile.TemporaryDirectory() as d:
    directory=Path(d);teachers=[{"identity":str(i).zfill(10),"account":"fixture-teacher-"+str(i)} for i in range(1,5)]
    initial=pair.reserve({"bindings":teachers},directory,True,protect)
    # Rehearse an existing pre-role-column registry, then upgrade in place via
    # the explicit local roster review. No existing codes or fingerprint change.
    with closing(sqlite3.connect(directory/"pairs.sqlite3")) as db, db:
        db.execute("ALTER TABLE local_bindings DROP COLUMN kind")
    assert pair.approved_status(directory,protect)==initial
    manager={"identity":"0000000005","account":"fixture-manager","kind":"manager-self"}
    updated=pair.reserve({"bindings":[*teachers,manager]},directory,True,protect)
    assert updated["registry"]==initial["registry"] and updated["bindings"][:4]==initial["bindings"]
    assert updated["bindings"][-1]=={"code":5,"account":"fixture-manager","kind":"manager-self"}
    assert pair.approved_status(directory,protect)==updated
    reject(lambda:pair.reserve({"bindings":[{k:v for k,v in manager.items() if k!="kind"}]},directory,True,protect))
    reject(lambda:pair.reserve({"bindings":[{**teachers[0],"kind":"manager-self"}]},directory,True,protect))
    reject(lambda:pair.reserve({"bindings":[{"identity":"0000000006","account":"fixture-manager-other","kind":"manager-self"}]},directory,True,protect))
    receipt=pair.receive(files([r["identity"] for r in [*teachers,manager]]),directory,True,protect)
    coded=pair.read_pair(receipt["id"],directory,True,protect)
    assert [x["teacher"] for x in coded["attendance"]]==[1,2,3,4,5]
    assert all(r["identity"] not in json.dumps(coded,ensure_ascii=False) for r in [*teachers,manager])
    assert all(r["identity"].encode() not in (directory/"pairs.sqlite3").read_bytes() for r in [*teachers,manager])
with tempfile.TemporaryDirectory() as d:
    directory=Path(d);pair.reserve({"identities":["TEST-A"]},directory)
    reject(lambda:pair.reserve({"bindings":[{"identity":"0000000001","account":"fixture-one"}]},directory,True,protect))
print("Protected local registry: stable unique allocation, unknown identities refused, original identifiers absent, medical type generalized, protected blobs, replay and mode isolation PASS ("+("real Windows DPAPI" if sys.platform=="win32" else "fixture protection API only")+")")
