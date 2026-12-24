'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),test=require('node:test');
const script=fs.readFileSync(require('node:path').join(__dirname,'../hani-role-session.js'),'utf8');
function boot(path,db={year:'١٤٤٨ هـ',sem12:1}){
 const calls=[],events=new Map(),storage=()=>{const a=new Map();return {getItem:k=>a.get(k)||null,setItem:(k,v)=>a.set(k,v),removeItem:k=>a.delete(k)}};
 const location=new URL(path,'https://school.example'),document={querySelector:()=>null,querySelectorAll:()=>[],addEventListener:(k,v)=>events.set(k,v),body:{}};
 const win={fetch:async(input,options)=>{calls.push({input,options});return new Response('{"ok":true}')},matchMedia:()=>({matches:false})};const c={window:win,location,document,db,URL,URLSearchParams,Headers,Request,Response,sessionStorage:storage(),localStorage:storage(),navigator:{},history:{replaceState(){}},MutationObserver:class{observe(){}},console};c.fetch=(...x)=>win.fetch(...x);vm.runInNewContext(script,c);
 const h=()=>calls.at(-1)?.options.headers;
 return {win,db,calls,events,headers:h,request:(path,init)=>win.fetch('/api/signing/'+path,init)};
}
test('raw manager captures explicit year/term while independent exact task and queue bypass remain unscoped',async()=>{
 const b=boot('/api/signing/v5-original/index.html');assert.equal(b.win.HaniAcademicTerm.current().academicYear,'1448');
 await b.request('staff-ledger/archive');assert.equal(b.headers().get('X-Hani-Academic-Year'),'1448');assert.equal(b.headers().get('X-Hani-Semester'),'1');
 const switched=new URL('/hani-staff-ledger.html?portal=1', 'https://school.example');assert.equal(b.win.HaniAcademicTerm.applyURL(switched),true);assert.equal(switched.searchParams.get('semester'),'1');
 b.db.sem12=2;await b.request('records');assert.equal(b.headers().get('X-Hani-Semester'),'2');
 await b.request('records/exact-record/sign',{method:'POST'});assert.equal(b.headers().get('X-Hani-Semester'),null);
 await b.request('attendance/prepare',{method:'POST',body:JSON.stringify({replay:{id:'old'}})});assert.equal(b.headers().get('X-Hani-Semester'),null);
 await b.request('records',{haniAcademicScope:false});assert.equal(b.headers().get('X-Hani-Semester'),null);assert.equal(b.calls.at(-1).options.haniAcademicScope,undefined);
 await b.request('teacher-portfolio');assert.equal(b.headers().get('X-Hani-Semester'),'2');
 await b.request('school-notices',{haniAcademicScope:false});assert.equal(b.headers().get('X-Hani-Semester'),null);
 const before=b.calls.length;b.db.year='1447-1448';assert.equal((await b.request('records')).status,409);assert.equal(b.calls.length,before);
});
test('mounted module retains captured context across raw state changes and exact tasks remain unscoped',async()=>{
 const b=boot('/hani-attendance-ui.html?portal=1&role=manager&academicYear=1448&semester=1');b.db.sem12=2;
 await b.request('attendance/period-workflow');assert.equal(b.headers().get('X-Hani-Semester'),'1');
 await b.request('attendance/absence-decision',{method:'POST'});assert.equal(b.headers().get('X-Hani-Semester'),null);
 const child=new URL('/hani-student-history.html?portal=1','https://school.example');b.win.HaniAcademicTerm.applyURL(child);assert.equal(child.searchParams.get('semester'),'1');
 const partial=boot('/hani-staff-ledger.html?role=manager&semester=1');assert.equal((await partial.request('staff-ledger/archive')).status,409);assert.equal(partial.calls.length,0);
 const teacher=boot('/hani-attendance-ui.html?role=teacher&academicYear=1448&semester=1');await teacher.request('attendance');assert.equal(teacher.headers().get('X-Hani-Semester'),null);assert.equal(teacher.headers().get('X-Hani-Role'),'teacher');
});
