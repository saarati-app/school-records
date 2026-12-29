import datetime as dt, hashlib, importlib.util, json, os, pathlib, tempfile, unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("plan",ROOT/"deploy/mrfqy-full-feature-plan.py")
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
def hashes(root):
    return {x.relative_to(root/"server-development").as_posix():hashlib.sha256(x.read_bytes()).hexdigest() for x in (root/"server-development").rglob("*.sql")}
def write_digest(path,data):path.write_text("".join(f"{v}  ./{k}\n" for k,v in sorted(data.items())))
def private(path,data):
    path.write_bytes(data);path.chmod(0o600)
class PlanTest(unittest.TestCase):
    def test_exact_sql_release_gate(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp=pathlib.Path(tmp);base=json.loads((ROOT/"deploy/school-full-feature-baseline.json").read_text())["sql"];new=hashes(ROOT);oldfile=tmp/"old";newfile=tmp/"new";write_digest(oldfile,base);write_digest(newfile,new)
            target="a"*40
            filtered=p.source_plan(ROOT,oldfile,newfile,p.LIVE,p.PARENT,p.PARENT_TREE,target,target)
            self.assertEqual(filtered,oldfile.read_text())
            for live,parent,tree,expected in [("b"*40,p.PARENT,p.PARENT_TREE,target),(p.LIVE,"b"*40,p.PARENT_TREE,target),(p.LIVE,p.PARENT,"b"*40,target),(p.LIVE,p.PARENT,p.PARENT_TREE,"b"*40)]:
                with self.assertRaises(ValueError):p.source_plan(ROOT,oldfile,newfile,live,parent,tree,target,expected)
            for changed in [{**new,"unknown.sql":"b"*64},{**new,"school-calendar.sql":"b"*64},{k:v for k,v in new.items() if k!="portfolio-evidence-choices.sql"}]:
                write_digest(newfile,changed)
                with self.assertRaises(ValueError):p.source_plan(ROOT,oldfile,newfile,p.LIVE,p.PARENT,p.PARENT_TREE,target,target)
            write_digest(newfile,new);write_digest(oldfile,{**base,"school-calendar.sql":new["school-calendar.sql"]})
            with self.assertRaises(ValueError):p.source_plan(ROOT,oldfile,newfile,p.LIVE,p.PARENT,p.PARENT_TREE,target,target)
            self.assertEqual([len(p.phase_tables(n)) for n in (51,55,56,58)],[51,55,56,58])
            self.assertEqual(len(p.sql_plan(ROOT).split("Reviewed table set mismatch"))-1,4)
    def test_flags_private_and_disabled(self):
        lines="HANI_SECOND_TERM_PORTFOLIO="+p.FLAG_VALUES["HANI_SECOND_TERM_PORTFOLIO"]+"\nHANI_SUPERVISOR_STAFF_OVERVIEW="+p.FLAG_VALUES["HANI_SUPERVISOR_STAFF_OVERVIEW"]+"\nHANI_GRADE_ONLY_SCHOOL=hani-acceptance-synthetic\nHANI_DATABASE_URL=SENSITIVE_TEST_SENTINEL"
        flags=p.flags_env(lines)
        self.assertEqual(len(flags),8);self.assertFalse(any("SENSITIVE" in x for x in flags))
        self.assertTrue(all(k+"=" in flags for k in p.OFF_FLAGS))
        for flag in p.OFF_FLAGS:
            with self.assertRaises(ValueError):p.flags_env(lines+"\n"+flag+"=unexpected")
        with self.assertRaises(ValueError):p.flags_env(lines.replace("hani-acceptance-synthetic","other-school"))
    def test_backup_receipt_checksum_and_frozen_row_proof(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp=pathlib.Path(tmp).resolve();receipt=tmp/"receipt";archive=tmp/"archive";private(archive,b"synthetic-not-a-real-archive"*100);digest=p.file_sha(archive)
            proof={"format":"HANI_EXTERNAL_BACKUP_PROOF_V1","source_release":p.LIVE,"source_database":"hani_acceptance","archive_sha256":digest,"verified_external_storage":True,"independent_restore_verified":True,"verified_at_utc":dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),"operator_reference":"synthetic-proof-1234","restored_table_sha256":{k:hashlib.sha256(k.encode()).hexdigest() for k in p.BASE_TABLES}}
            private(receipt,json.dumps(proof).encode())
            self.assertEqual(p.backup_evidence(str(receipt),str(archive),digest),proof)
            for t,hash in proof["restored_table_sha256"].items():(tmp/("hani_acceptance."+t)).write_text(hash+"\n")
            p.match_external(str(receipt),str(archive),digest,tmp)
            (tmp/("hani_acceptance."+p.BASE_TABLES[0])).write_text("f"*64+"\n")
            with self.assertRaises(ValueError):p.match_external(str(receipt),str(archive),digest,tmp)
            wrong={**proof,"independent_restore_verified":False};private(receipt,json.dumps(wrong).encode())
            with self.assertRaises(ValueError):p.backup_evidence(str(receipt),str(archive),digest)
            private(receipt,json.dumps(proof).encode());archive.chmod(0o644)
            with self.assertRaises(ValueError):p.backup_evidence(str(receipt),str(archive),digest)
if __name__=="__main__":unittest.main()
