#!/usr/bin/env python3
"""Pure preflight negative and configuration transition tests, no host or DB."""
import importlib.util, pathlib, unittest, copy
P=pathlib.Path(__file__).with_name("mrfqy-active-calendar-update-plan.py")
s=importlib.util.spec_from_file_location("plan",P); p=importlib.util.module_from_spec(s);s.loader.exec_module(p)
M=dict(format="HANI_FULL_FEATURE_PREPARED_V1",previous_release=p.PREVIOUS,prepared_release=p.OLD,external_backup_sha256=p.BACKUP,local_backup_sha256="a"*64,table_count=58,authoring_enabled=False,legacy_fingerprints_preserved=True)
A=dict(format="HANI_FULL_FEATURE_ACTIVATED_SYNTHETIC_V1",release=p.OLD,authoring_enabled=True,scope=p.SCHOOL,activated_at_utc="2026-12-29T08:00:00Z")
E={**p.FLAGS,"HOSTNAME":"fixture","HANI_DATABASE_URL":"postgresql://hani:mock@127.0.0.1/hani_acceptance","HANI_CLEAN_GENERATION":"a"*40,"HANI_PILOT_DEPLOYED_AT":"2026-12-29T07:00:00Z","OLD_FLAG":"same"}
T="2026-12-29T09:00:00Z"
def rows(d):return [f"{k}={v}" for k,v in d.items()]
class Tests(unittest.TestCase):
 def test_exact_active(self):
  n=p.plan(M,A,rows(E)+["HOSTNAME=fixture"],T)
  self.assertEqual({k for k in n if E[k]!=n[k]},p.RELEASE_KEYS)
  for k,v in p.FLAGS.items():
   if k not in p.RELEASE_KEYS:self.assertEqual(n[k],v)
 def test_duplicate_reject(self):
  for bad in ["HOSTNAME=changed","HANI_SECOND_TERM_RECORDS="+E["HANI_SECOND_TERM_RECORDS"],"HANI_DATABASE_URL="+E["HANI_DATABASE_URL"]]:
   with self.assertRaises(ValueError):p.plan(M,A,rows(E)+[bad],T)
  with self.assertRaises(ValueError):p.plan(M,A,rows(E)+["HOSTNAME=fixture"]*2,T)
 def test_active_flags_and_synthetic(self):
  for k in p.FLAGS:
   with self.assertRaises(ValueError):p.plan(M,A,rows({**E,k:"bad"}),T)
  for k,v in [("HANI_DATABASE_URL","postgresql://hani:mock@remote/hani_acceptance"),("HANI_LOCAL_ACCEPTANCE","1"),("NODE_TLS_REJECT_UNAUTHORIZED","0"),("HANI_FULL_FEATURE_MIGRATION_CONFIRM","1"),("HANI_FULL_FEATURE_ACTIVATION_CONFIRM","1")]:
   with self.assertRaises(ValueError):p.plan(M,A,rows({**E,k:v}),T)
 def test_receipts(self):
  for k in M:
   m={**M,k:"invalid"}
   with self.assertRaises((ValueError,TypeError)):p.plan(m,A,rows(E),T)
  for k in A:
   with self.assertRaises((ValueError,TypeError)):p.plan(M,{**A,k:"invalid"},rows(E),T)
 def test_no_old_receipt_rewrite(self):
  m,a,e=copy.deepcopy(M),copy.deepcopy(A),copy.deepcopy(E);p.plan(m,a,rows(e),T);self.assertEqual(m,M);self.assertEqual(a,A);self.assertEqual(e,E)
 def test_podman_drop_representation(self):
  sec={"ReadonlyRootfs":True,"Privileged":False,"CapDrop":["CAP_CHOWN","CAP_DAC_OVERRIDE","CAP_FOWNER","CAP_SETGID","CAP_SETUID","CAP_SETPCAP","CAP_NET_BIND_SERVICE","CAP_KILL","CAP_SYS_CHROOT","CAP_AUDIT_WRITE","CAP_SETFCAP"],"CapAdd":[],"SecurityOpt":["no-new-privileges"],"RestartPolicy":{"Name":"unless-stopped"}}
  zero="CapEff:\t0000000000000000\nCapBnd:\t0000000000000000\nNoNewPrivs:\t1\n"
  p.verify_host_security(sec,sec,zero,zero)
  p.verify_host_security({**sec,"CapDrop":["ALL"]},{**sec,"CapDrop":["ALL"]},zero,zero)
  for bad in (None,{},"null","",zero.replace("CapEff:","CapInh:"),zero.replace("CapBnd:\t0000000000000000","CapBnd:\t0000000000000001"),zero.replace("CapEff:\t0000000000000000","CapEff:\t0000000000000001"),zero.replace("NoNewPrivs:\t1","NoNewPrivs:\t0"),zero+"CapEff:\t0000000000000000\n",zero.replace("CapBnd:\t0000000000000000\n","")):
   with self.assertRaises(ValueError):p.verify_host_security(sec,sec,bad,zero)
   with self.assertRaises(ValueError):p.verify_host_security(sec,sec,zero,bad)
  for changed in ({"CapAdd":["CAP_SYS_ADMIN"]},{"CapDrop":["ALL"]},{"ReadonlyRootfs":False},{"Privileged":True},{"SecurityOpt":[]},{"RestartPolicy":{"Name":"no"}}):
   with self.assertRaises(ValueError):p.verify_host_security(sec,{**sec,**changed},zero,zero)
  for key in ("CapAdd","CapDrop","SecurityOpt","ReadonlyRootfs"):
   no={k:v for k,v in sec.items() if k!=key}
   with self.assertRaises(ValueError):p.verify_host_security(no,no,zero,zero)
 def test_exact_term2(self):
  self.assertEqual(p.TERMS,("1448|1|2026-08-23|2027-01-06|1","1448|2|2027-01-17|2027-06-24|2"))
if __name__=="__main__":unittest.main()
