'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),p=require('../server-development/sequential-policy.cjs');
const manager={id:'m',school:'s',role:'manager'},teacher={id:'t',school:'s',role:'teacher'},other={id:'t2',school:'s',role:'teacher'},foreign={id:'t',school:'foreign',role:'teacher'};
const ink={version:1,strokes:[{width:.02,points:[[.1,.2],[.3,.4]]}]};
const make=()=>p.create(manager,'r','test',[{id:'initial',account:'m',role:'manager'},{id:'teacher',account:'t',role:'teacher'}]);
test('reject out of order, wrong identity, wrong school, malformed ink and stale revisions',()=>{let r=make();assert.throws(()=>p.sign(teacher,r,1,'teacher',ink));assert.throws(()=>p.approve(manager,r,1));r=p.sign(manager,r,1,'initial',ink);for(const actor of [other,foreign,manager])assert.throws(()=>p.sign(actor,r,2,'teacher',ink));assert.throws(()=>p.sign(teacher,r,1,'teacher',ink));assert.throws(()=>p.sign(teacher,r,2,'teacher',{version:1,strokes:[]}));assert.equal(r.slots[1].ink,null);});
test('approve locks record and reopening archives signatures with reason',()=>{let r=make();r=p.sign(manager,r,1,'initial',ink);r=p.sign(teacher,r,2,'teacher',ink);assert.throws(()=>p.approve(teacher,r,3));r=p.approve(manager,r,3);assert.throws(()=>p.edit(manager,r,4,'changed'));assert.throws(()=>p.sign(teacher,r,4,'teacher',ink));assert.throws(()=>p.reopen(manager,r,4,' '));assert.throws(()=>p.reopen(teacher,r,4,'test'));let n=p.reopen(manager,r,4,'correction');assert.equal(n.approval,null);assert.equal(n.history[0].snapshot.approval.digest,r.approval.digest);assert.deepEqual(n.history[0].snapshot.slots[1].ink,ink);assert.ok(n.slots.every(s=>s.ink===null));assert.equal(n.version,5);});
test('editing draft invalidates signatures without mutating source',()=>{let r=p.sign(manager,make(),1,'initial',ink);let n=p.edit(manager,r,2,'changed');assert.ok(r.slots[0].ink);assert.equal(n.slots[0].ink,null);assert.equal(n.version,3);});

test('approval digest survives JSONB key order and detects changed approved content',()=>{let r=p.sign(manager,make(),1,'initial',ink);r=p.sign(teacher,r,2,'teacher',ink);r=p.approve(manager,r,3);const reorder=x=>Array.isArray(x)?x.map(reorder):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).reverse().map(k=>[k,reorder(x[k])])):x;assert.equal(p.verify(reorder(r)),true);assert.equal(p.verify({...r,body:'changed'}),false);assert.throws(()=>p.reopen(manager,{...r,body:'changed'},4,'reason'));});

test('signing mode and size are validated and bound to approval',()=>{let r=make();assert.throws(()=>p.sign(manager,r,1,'initial',ink,'proxy',1));assert.throws(()=>p.sign(manager,r,1,'initial',ink,'remote',2));r=p.sign(manager,r,1,'initial',ink,'in-person',.5);assert.equal(r.slots[0].method,'in-person');assert.equal(r.slots[0].size,.5);r=p.sign(teacher,r,2,'teacher',ink);r=p.approve(manager,r,3);assert.equal(p.verify(r),true);r.slots[0].size=1;assert.equal(p.verify(r),false);});

test('proxy requires explicit current signer delegation and records actual actor',()=>{let r=p.sign(manager,make(),1,'initial',ink);assert.throws(()=>p.sign(manager,r,2,'teacher',ink,'proxy'));assert.throws(()=>p.delegate(manager,r,2,'teacher','m','reason'));r=p.delegate(teacher,r,2,'teacher','m','authorized');let revoked=p.delegate(teacher,r,3,'teacher',null);assert.throws(()=>p.sign(manager,revoked,4,'teacher',ink,'proxy'));r=p.sign(manager,r,3,'teacher',ink,'proxy');assert.equal(r.slots[1].account,'t');assert.equal(r.slots[1].signedBy,'m');assert.equal(r.slots[1].method,'proxy');assert.equal(r.slots[1].delegation.authorizedBy,'t');assert.equal(p.verify(p.approve(manager,r,4)),true);});

test('source PDF and placement share the approval digest and reject tampering',()=>{const source={pdf:'JVBERi0=',positions:[{slot:'a',page:1,x:.1,y:.2,w:.4,h:.15}]};let r=p.create(manager,'source','test',[{id:'a',account:'m',role:'manager'}],source);r=p.sign(manager,r,1,'a',ink);r=p.approve(manager,r,2);assert.equal(p.verify(r),true);const changed=JSON.parse(JSON.stringify(r));changed.source.positions[0].x=.2;assert.equal(p.verify(changed),false);const changedPdf=JSON.parse(JSON.stringify(r));changedPdf.source.pdf+='A';assert.equal(p.verify(changedPdf),false);assert.equal(p.verify(p.reopen(manager,r,3,'correction').history[0].snapshot),true);});

const reviewed=()=>p.create(manager,'reviewed','reviewed draft',[{id:'manager',account:'m',role:'manager'},{id:'teacher',account:'t',role:'teacher'}],null,null,{schema:1,teacher:'t',from:'2026-12-13',to:'2026-12-13'});
test('reviewed absence requires the assigned teacher signature; written response is optional and atomic',()=>{
 let r=reviewed();
 assert.deepEqual(r.accountability,{schema:1,approvalContract:'classified-signature-v2',teacher:'t',from:'2026-12-13',to:'2026-12-13'});
 r=p.sign(manager,r,1,'manager',ink,'remote',1,'must be ignored');
 assert.equal(r.accountability.reply,undefined);
 assert.throws(()=>p.delegate(teacher,r,2,'teacher','m','reason'),{status:403});
 assert.throws(()=>p.sign(other,r,2,'teacher',ink,'remote',1,'wrong teacher'),{status:403});
 for(const bad of ['a'.repeat(2001),{},null])assert.throws(()=>p.sign(teacher,r,2,'teacher',ink,'remote',1,bad),{status:400});
 for(const optional of [undefined,'  ']){const blank=p.sign(teacher,r,2,'teacher',ink,'remote',1,optional);assert.equal(blank.accountability.reply,'');assert.equal(blank.slots[1].signedBy,'t');assert.equal(p.verify(p.approve(manager,blank,3,{accepted:true,classification:'إجازة مرضية',ink})),true);}
 assert.throws(()=>p.sign(teacher,r,2,'teacher',null,'remote',1,undefined),{status:400});
 assert.equal(r.slots[1].ink,null);assert.equal(r.version,2);
 const signed=p.sign(teacher,r,2,'teacher',ink,'remote',1,'   إفادة\r\nتجريبية   ');
 assert.equal(signed.accountability.reply,'إفادة\nتجريبية');assert.equal(signed.slots[1].signedBy,'t');
 assert.throws(()=>p.edit(manager,signed,3,'different data'),{status:409});
});
test('decision and reply are bound to approval, retained on reopen, and do not change legacy approvals',()=>{
 let r=reviewed();r=p.sign(manager,r,1,'manager',ink);r=p.sign(teacher,r,2,'teacher',ink,'remote',1,'إفادة تجريبية');
 assert.throws(()=>p.approve(teacher,r,3,'wrong actor'),{status:403});
 for(const bad of [undefined,'  ','a'.repeat(2001),'قرار تجريبي'])assert.throws(()=>p.approve(manager,r,3,bad),{status:400});
 const approved=p.approve(manager,r,3,{accepted:true,classification:'إجازة مرضية',ink});assert.equal(approved.accountability.decision,'قبول العذر — إجازة مرضية');assert.deepEqual(approved.accountability.finalInk,ink);assert.equal(p.verify(approved),true);
 for(const field of ['reply','decision','teacher','from','to'])assert.equal(p.verify({...approved,accountability:{...approved.accountability,[field]:'modified'}}),false);
 const {accountability,...without}=approved;assert.equal(p.verify(without),false);
 const reopened=p.reopen(manager,approved,4,'correct evidence');assert.deepEqual(reopened.accountability,reviewed().accountability);
 assert.deepEqual(reopened.history[0].snapshot.accountability,accountability);assert.equal(p.verify(reopened.history[0].snapshot),true);
 assert.equal(r.accountability.decision,undefined);
 let legacy=make();legacy=p.sign(manager,legacy,1,'initial',ink);legacy=p.sign(teacher,legacy,2,'teacher',ink);
 legacy=p.approve(manager,legacy,3);assert.equal('accountability' in legacy,false);assert.equal(p.verify(legacy),true);
});

test('paper attendance binds the two typed teacher times and three personal signatures to approval',()=>{
 let r=p.createPaperAttendance(manager,'paper-attendance-fixture',{teacher:'t',date:'2026-12-16',displayName:'معلم تجريبي'});
 assert.deepEqual(r.slots.map(s=>s.id),['arrival','departure','manager']);
 assert.throws(()=>p.sign(manager,r,1,'arrival',ink,'proxy',1,null,'06:45'),{status:403});
 r=p.sign(teacher,r,1,'arrival',ink,'remote',1,null,'٠٦:٤٥');
 assert.equal(r.paperAttendance.arrival,'06:45');
 assert.throws(()=>p.sign(teacher,r,2,'departure',ink,'remote',1,null,'06:44'),{status:400});
 assert.equal(r.slots[1].ink,null);
 r=p.sign(teacher,r,2,'departure',ink,'remote',1,null,'10:26');
 r=p.sign(manager,r,3,'manager',ink);r=p.approve(manager,r,4);
 assert.equal(p.verify(r),true);
 assert.equal(p.verify({...r,paperAttendance:{...r.paperAttendance,departure:'10:27'}}),false);
 // Paper corrections now use clean-hodoor's dedicated immutable archive path.
 // Actual delegated paper PG tests cover new-version correction and original bytes.
 assert.throws(()=>p.reopen(manager,r,5,'سبب تجريبي'),{status:409});
 assert.equal(r.paperAttendance.arrival,'06:45');
 assert.equal(r.paperAttendance.departure,'10:26');
 assert.equal(p.verify(r),true);
});

test('accountability reply attachments are signer-scoped, hashed into approval and retained in reopened history',()=>{
 const f={name:'synthetic-proof.pdf',type:'application/pdf',data:Buffer.from('%PDF-1.4\nSynthetic only').toString('base64')};
 let r=p.create(manager,'staff-attachment','Synthetic only',[{id:'manager',account:'m',role:'manager'},{id:'teacher',account:'t',role:'teacher'}],null,null,{schema:1,teacher:'t',from:'2026-12-22',to:'2026-12-22'});
 r=p.sign(manager,r,1,'manager',ink);
 assert.throws(()=>p.sign(other,r,2,'teacher',ink,'remote',1,'reply',undefined,[f]));
 assert.throws(()=>p.sign(teacher,r,2,'teacher',ink,'remote',1,'reply',undefined,[{...f,type:'text/html'}]));
 r=p.sign(teacher,r,2,'teacher',ink,'remote',1,'reply',undefined,[f]);
 assert.equal(r.accountability.attachments[0].data,f.data);assert.match(r.accountability.attachments[0].sha,/^[a-f0-9]{64}$/);
 r=p.approve(manager,r,3,{accepted:true,classification:'إجازة مرضية',ink});assert.equal(p.verify(r),true);
 const changed=JSON.parse(JSON.stringify(r));changed.accountability.attachments[0].data='changed';assert.equal(p.verify(changed),false);
 const reopened=p.reopen(manager,r,4,'correction');assert.equal(reopened.accountability.attachments,undefined);assert.equal(reopened.history[0].snapshot.accountability.attachments[0].data,f.data);
});

test('accountability identity snapshots immutable bound names without changing historical schema',()=>{
 const create=names=>p.create(manager,'named','Synthetic only',[{id:'manager',account:'m',role:'manager'},{id:'teacher',account:'t',role:'teacher'}],null,null,{schema:1,teacher:'t',from:'2026-12-22',to:'2026-12-22',...names});
 assert.throws(()=>create({teacherName:'fake\nname'}),{status:400});
 let r=create({teacherName:'معلم تجريبي',managerName:'مدير تجريبي'});
 r=p.sign(manager,r,1,'manager',ink);r=p.sign(teacher,r,2,'teacher',ink,'remote',1,'reply');r=p.approve(manager,r,3,{accepted:true,classification:'إجازة مرضية',ink});
 assert.equal(p.verify(r),true);
 assert.equal(p.verify({...r,accountability:{...r.accountability,teacherName:'اسم مختلف'}}),false);
 const reopened=p.reopen(manager,r,4,'correction');assert.equal(reopened.accountability.teacherName,'معلم تجريبي');assert.equal(reopened.history[0].snapshot.accountability.managerName,'مدير تجريبي');
 assert.equal(create({}).accountability.teacherName,undefined);
});

test('structured accountability approval validates acceptance and final ink, archives the original decision on reopening',()=>{const m={id:'m',school:'s',role:'manager'},t={id:'t',school:'s',role:'teacher'},v={version:1,strokes:[{width:.02,points:[[.1,.2],[.7,.8]]}]};let r=p.create(m,'structured-absence','مساءلة غياب',[{id:'manager',role:'manager',account:m.id},{id:'teacher',role:'teacher',account:t.id}],null,null,{schema:1,teacher:t.id,from:'2026-12-23',to:'2026-12-23'});r=p.sign(m,r,1,'manager',v);r=p.sign(t,r,2,'teacher',v,'remote',1,'إفادة');for(const d of [{accepted:true,classification:'غياب دون عذر',ink:v},{accepted:false,classification:'إجازة مرضية',ink:v},{accepted:true,classification:'إجازة مرضية',ink:null},{accepted:true,classification:'arbitrary',ink:v}])assert.throws(()=>p.approve(m,r,3,d),{status:400});const a=p.approve(m,r,3,{accepted:true,classification:'إجازة مرضية',ink:v});assert.equal(a.accountability.decision,'قبول العذر — إجازة مرضية');assert.deepEqual(a.accountability.finalInk,v);assert.ok(p.verify(a));const tampered=structuredClone(a);tampered.accountability.finalInk.strokes[0].points[0][0]=.3;assert.equal(p.verify(tampered),false);const next=p.reopen(m,a,4,'تصحيح تجريبي');assert.equal(next.accountability.classification,undefined);assert.equal(next.accountability.finalInk,undefined);assert.deepEqual(next.history[0].snapshot.accountability.finalInk,v);assert.equal(p.verify(next.history[0].snapshot),true);});

test('historical markerless accountability keeps existing free-text approval and immutable history',()=>{let old=reviewed();delete old.accountability.approvalContract;old=p.sign(manager,old,1,'manager',ink);old=p.sign(teacher,old,2,'teacher',ink,'remote',1,'إفادة سابقة');const approved=p.approve(manager,old,3,'قرار سابق محفوظ');assert.equal(approved.accountability.decision,'قرار سابق محفوظ');assert.equal(approved.accountability.finalInk,undefined);assert.ok(p.verify(approved));const next=p.reopen(manager,approved,4,'تصحيح');assert.equal(next.accountability.approvalContract,'classified-signature-v1');assert.equal(next.history[0].snapshot.accountability.approvalContract,undefined);assert.equal(p.verify(next.history[0].snapshot),true);});
