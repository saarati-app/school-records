'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),core=require('../server/reconcile.cjs'),{propose}=require('../server/proposals.cjs');
const policy=require('../../../../server-development/sequential-policy.cjs'),pdf=require('../server/incident-pdf.cjs');
(async()=>{
 const school='hani-acceptance-synthetic',manager={id:'m1',school,role:'manager'},teacher={id:'t1',role:'teacher',school,label:'معلم تجريبي'},day='2027-01-03';
 const st=core.ingest(core.newStore(),{attendance:[{teacher:'t1',day,state:'present',arrival:'07:10',departure:'10:45'}]}).store;
 const [draft]=propose(manager,teacher,core.events(st,{schedule:{[day]:{from:'06:45',to:'11:33'}}}),{from:day,to:day});
 const ink={version:1,strokes:[{width:0.02,points:[[0,0],[0.5,0.5],[1,0.1]]}]};
 const preview=await pdf.render(draft.record,{preview:true});
 assert.equal(preview.subarray(0,4).toString(),'%PDF');
 const first=policy.sign(manager,draft.record,1,'manager',ink);
 const second=policy.sign(teacher,first,2,'teacher',ink,'remote',1,'إفادة وهمية للتجربة');
 const final=policy.approve(manager,second,3,{accepted:false,reason:'سبب القرار التجريبي',ink});
 assert(policy.verify(final));
 const approved=await pdf.render(final);assert.equal(approved.subarray(0,4).toString(),'%PDF');
 if(process.env.HODOOR_PDF_OUTPUT){fs.writeFileSync(process.env.HODOOR_PDF_OUTPUT+'/preview.pdf',preview);fs.writeFileSync(process.env.HODOOR_PDF_OUTPUT+'/approved.pdf',approved)}
 const doc=await require('pdf-lib').PDFDocument.load(approved);assert(doc.getPageCount()===1);
 console.log('Actual ministry renderer returned preview and approved synthetic PDF, pages='+doc.getPageCount());
})().catch(e=>{console.error(e);process.exitCode=1});
