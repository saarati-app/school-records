"""Regression: mixed ranged and single-day permissions, synthetic data only."""
import base64, importlib.util, json, pathlib, subprocess, tempfile
from openpyxl import Workbook
root=pathlib.Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("pair",root.parent/"server"/"pair.py")
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
with tempfile.TemporaryDirectory() as tmp:
    folder=pathlib.Path(tmp)
    # Fixed artificial HMAC key used by syntheticEnvelope; never use in production.
    orig=p.os.urandom;p.os.urandom=lambda length:bytes([7])*length
    try:p.reserve({"identities":["TEST-A","TEST-B","TEST-C"]},folder)
    finally:p.os.urandom=orig
    def book(name,head,rows):
        b=Workbook();s=b.active;s.append(head)
        for row in rows:s.append(row)
        path=folder/name;b.save(path)
        return base64.b64encode(path.read_bytes()).decode()
    a=book("a.xlsx",["السجل المدني","الإسم","التاريخ","حالة التحضير","توقيت الحضور","توقيت الإنصراف"],
        [["TEST-A","اسم وهمي","2026-12-30","مكتمل","07:00","11:00"],
         ["TEST-A","اسم وهمي","2026-12-31","مكتمل","07:00","11:00"],
         ["TEST-B","اسم وهمي","2026-12-31","مكتمل","07:00","11:00"]])
    b=book("b.xlsx",["رقم الطلب","السجل المدني","اسم الموظف","حالة الطلب","نوع الطلب","من وقت","إلى وقت","من تاريخ","إلى تاريخ"],
        [["REQ-A","TEST-A","اسم وهمي","مقبول","شخصي","-","-","2026-12-28","2026-12-31"],
         ["REQ-B","TEST-B","اسم وهمي","مقبول","شخصي","06:45","07:00","2026-12-31","2026-12-31"]])
    payload={"attendance":a,"permissions":b,"from":"2026-12-28","to":"2026-12-31"}
    r=p.receive(payload,folder)
    assert p.receive(payload,folder)["duplicate"]
    stored=p.read_pair(r["id"],folder)
    assert len(stored["permissions"])==3
    assert all(stored["permissions"][-1][k] is None for k in p.extra_permission_columns)
    (folder/"expected.json").write_text(json.dumps(stored,ensure_ascii=False), encoding="utf-8")
    subprocess.run(["node",str(root/"receipt-parity.cjs"),str(folder)],check=True,cwd=root)
print("PASS Python roundtrip and mixed permission canonical receipt")
