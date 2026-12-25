'use strict';const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');test('school numeric dates preserve year-left day-right and round trip Umm al Qura',()=>{const src=fs.readFileSync(require('node:path').join(__dirname,'../operations4991.js'),'utf8');const code=src.slice(src.indexOf('const cal='),src.indexOf('function decorateDates'));const f=vm.runInNewContext("(function(){const ar=s=>String(s).replace(/\\d/g,x=>'٠١٢٣٤٥٦٧٨٩'[x]);"+code+";return {dateDisplay,isoFromHijri}})()");assert.equal(f.dateDisplay('2026-12-16','gregory'),'٢٠٢٦-١٢-١٦');const h=f.dateDisplay('2026-12-16','islamic-umalqura');const parts=h.replace(/[٠-٩]/g,x=>'٠١٢٣٤٥٦٧٨٩'.indexOf(x)).split('-').map(Number);assert.equal(f.isoFromHijri(...parts),'2026-12-16');assert.match(h,/^[٠-٩]{4}-[٠-٩]{2}-[٠-٩]{2}$/);});
test('legacy document display and canvas date paths use hyphen separators and isolated numeric runs',()=>{const root=require('node:path').join(__dirname,'..');const html=fs.readFileSync(root+'/index.html','utf8'),daily=fs.readFileSync(root+'/daily4992.js','utf8');const fn=html.slice(html.indexOf('function dualDate4932('),html.indexOf('function fmtUI4932('));const dual=vm.runInNewContext(fn+';dualDate4932');const v=dual('2026-12-16');assert.match(v,/\u2066٢٠٢٦-١٢-١٦\u2069/);assert.ok(!v.includes('/'));assert.ok(daily.includes("x.direction=/^\\u2066"));});
test('both official canvas header paths include centered basmala above ministry logo',()=>{const daily=fs.readFileSync(require('node:path').join(__dirname,'../daily4992.js'),'utf8');assert.ok(daily.includes("txt('بسم الله الرحمن الرحيم',445,10,350,28,20,'center',hue,true)"));assert.ok(daily.includes("text('بسم الله الرحمن الرحيم',445,10,350,28,20,'center',true,hue)"));});

test('clean dates use a single numeric calendar for all roles and preserve the exact Windows reading order',async()=>{
 const {calendarParts,displayDate,isolatedDate,hijriInput,todayISO}=await import('../clean-v5/dates.js');
 assert.deepEqual(calendarParts('2026-12-25'),{year:'1448',month:'07',day:'16'});
 assert.equal(displayDate('2026-12-25'),'١٤٤٨/٠٧/١٦');
 assert.equal(displayDate('2026-12-25','gregory'),'٢٠٢٦/١٢/٢٥');
 assert.equal(isolatedDate('2026-12-25'),'\u2066١٤٤٨/٠٧/١٦\u2069 هـ');
 assert.equal(hijriInput('2026-12-25'),'16/07/1448');
 assert.equal(todayISO(new Date('2026-12-24T21:01:00Z')),'2026-12-25');
 const method=Intl.DateTimeFormat.prototype.formatToParts;
 try{
  Intl.DateTimeFormat.prototype.formatToParts=function(...args){let p=method.apply(this,args);return this.resolvedOptions().calendar==='islamic-umalqura'?p.map(x=>x.type==='month'?{...x,value:'رجب'}:x):p};
  assert.equal(displayDate('2026-12-25'),'١٤٤٨/٠٧/١٦');
 }finally{Intl.DateTimeFormat.prototype.formatToParts=method}
 const seen=new Set();for(let i=0;i<360;i++){const date=new Date(Date.UTC(2026,6,1+i));const p=calendarParts(date);assert.match(displayDate(date),/^[٠-٩]{4}\/[٠-٩]{2}\/[٠-٩]{2}$/);seen.add(p.month)}assert.equal(seen.size,12);
});
