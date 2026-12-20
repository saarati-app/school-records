'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Pool}=require('pg'),{open}=require('../server-development/account-admin.cjs'),stage=require('../server-development/legacy-stage.cjs'),{sessions}=require('../server-development/sequential-http.cjs');
test('manager provisions bound accounts and controls one shared supervisor gate',async()=>{
 const pool=new Pool({connectionString:process.env.HANI_TEST_DB}),m={id:'generated-m'},s='generated-school';
 try{
 await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('generated-m',$1,'manager'),('generated-st',$1,'student'),('generated-old-sup',$1,'supervisor'),('generated-other-st','other-generated','student'),('generated-other-sup','other-generated','supervisor')",[s]);
 await pool.query("INSERT INTO hani_student_profiles(school,student,name,grade,section) VALUES ($1,'generated-st','Synthetic',1,'A'),('other-generated','generated-other-st','Other',1,'A')",[s]);
 const admin=open(pool),auth=sessions(pool),legacy=stage.open(pool);
 await legacy.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,staff:[{id:'staff-a',name:'Synthetic Teacher'}],events:[]}});
 const teacherReq={expectedAccount:m.id,revision:1,source:'staff-a',generate:true};
 const teacher=await legacy.bindTeacher(m,teacherReq);
 assert.equal(teacher.generated,true);assert.equal((await auth.verify(await auth.login(teacher.target,teacher.password))).id,teacher.target);
 await assert.rejects(legacy.bindTeacher(m,teacherReq),{status:409});
 const ledger=require('../server-development/staff-ledger.cjs').open(pool);
 const absence={expectedAccount:m.id,teacher:teacher.target,sourceStaff:'staff-a',day:'2026-12-20',note:'Synthetic reason'};
 await assert.rejects(ledger.addLegacyAbsence(m,{...absence,sourceStaff:'not-a-staff'}),{status:409});
 await assert.rejects(ledger.addLegacyAbsence(m,{...absence,teacher:'generated-old-sup'}),{status:409});
 assert.equal((await ledger.addLegacyAbsence(m,absence)).created,true);
 assert.equal((await ledger.addLegacyAbsence(m,absence)).created,false);
 assert.equal((await ledger.list(m,teacher.target,absence.day,absence.day)).events.length,1);

 const parentReq={action:'generate-parent',expectedManager:m.id,student:'generated-st'};
 await assert.rejects(admin.change(m,{...parentReq,student:'generated-other-st'}),{status:404});
 await assert.rejects(admin.change({id:teacher.target},parentReq),{status:403});
 const parent=await admin.change(m,parentReq);
 assert.equal((await auth.verify(await auth.login(parent.id,parent.password))).id,parent.id);
 assert.equal((await pool.query('SELECT approved_by FROM hani_sign_parent_links WHERE parent=$1 AND student=$2',[parent.id,'generated-st'])).rows[0].approved_by,m.id);
 await assert.rejects(admin.change(m,parentReq),{status:409});
 const roster=await admin.list(m);assert.equal(roster.students[0].linked,true);assert.ok(!JSON.stringify(roster).includes(parent.password));
 await auth.provision('generated-old-sup','SyntheticOld123');await auth.provision('generated-other-sup','SyntheticOther123');
 const old=await auth.login('generated-old-sup','SyntheticOld123'),other=await auth.login('generated-other-sup','SyntheticOther123');
 const gate={action:'shared-supervisor',expectedManager:m.id,enabled:true};
 const first=await admin.change(m,gate),one=await auth.login(first.account,first.code),two=await auth.login(first.account,first.code);
 assert.equal((await auth.profile(await auth.verify(one))).role,'supervisor');
 await assert.rejects(auth.verify(old),{status:401});
 const second=await admin.change(m,gate);assert.equal(second.account,first.account);assert.notEqual(second.code,first.code);
 await assert.rejects(auth.verify(one),{status:401});await assert.rejects(auth.verify(two),{status:401});await assert.rejects(auth.login(first.account,first.code),{status:401});
 const current=await auth.login(second.account,second.code);
 await admin.change(m,{...gate,enabled:false});
 await assert.rejects(auth.verify(current),{status:401});await assert.rejects(auth.login(second.account,second.code),{status:401});
 assert.equal((await auth.verify(other)).id,'generated-other-sup');
 }finally{await pool.end()}
});
