const {test,expect}=require('@playwright/test');const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');const source=fs.readFileSync(path.join(process.env.GITHUB_WORKSPACE,'daily4992.js'),'utf8');const fn=vm.runInNewContext(source.slice(source.indexOf('function teacherFullRecord4992('),source.indexOf('window.haniTeacherFullRecord4992='))+';teacherFullRecord4992');const base={pages:[{official14:'ledger'}]},inq=e=>({official14:'inquiry',event:e}),wait=es=>({pages:es.map(e=>({official14:'waiting',events:[e]}))});
test('teacher cumulative file includes own inquiry, waiting, and signature data in chronological order',()=>{const own={id:'a',absent:'t',date:'2026-12-15',sign37:{director:{image:'signed'}},rows:[{period:1,cover:'x'}]},other={id:'b',absent:'x',date:'2026-12-16',rows:[{period:1,cover:'t'},{period:2,cover:'y'}]},early={id:'c',absent:'t',date:'2026-12-14',rows:[]};const d=fn('t',{events:[own,other,early]},base,inq,wait,'Teacher');expect(d.pages.filter(p=>p.official14==='inquiry').map(p=>p.event.id)).toEqual(['c','a']);expect(d.pages.find(p=>p.event?.id==='a').event.sign37.director.image).toBe('signed');expect(d.pages.filter(p=>p.official14==='waiting').map(p=>p.events[0].rows.length)).toEqual([1,1]);expect(other.rows.length).toBe(2);expect(base.pages.length).toBe(1);});
test('empty cumulative file preserves ledger without fabricated events',()=>{const d=fn('t',{events:[{id:'z',absent:'x',date:'2026-12-15',rows:[]}]},base,inq,wait,'Teacher');expect(d.pages).toEqual(base.pages);expect(d.path).toContain('/t.pdf');});

test('official ledger renders real canvas pixels with isolated dual dates and repeated header',async({page})=>{
 const ops=fs.readFileSync(path.join(process.env.GITHUB_WORKSPACE,'operations4991.js'),'utf8');
 const dateCode=ops.slice(ops.indexOf('const cal='),ops.indexOf('function decorateDates'));
 const renderer=source.slice(source.indexOf('async function render(p)'),source.indexOf('const expand=expand14'));
 const result=await page.evaluate(async({dateCode,renderer})=>{
  const num=v=>String(v??'').replace(/\d/g,n=>'٠١٢٣٤٥٦٧٨٩'[n]);
  const dateDisplay=new Function('ar',dateCode+';return dateDisplay')(num);
  const isoText=v=>v?'\u2066'+dateDisplay(v,'islamic-umalqura')+'\u2069':'';
  const gregText=v=>v?'\u2066'+dateDisplay(v,'gregory')+'\u2069':'';
  const calls=[], original=CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText=function(t,...args){calls.push({t:String(t),direction:this.direction,x:args[0],y:args[1]});return original.call(this,t,...args)};
  try{
   const render=new Function('num','isoText','gregText','day','db','load14','hue','pale',renderer+';return render')(num,isoText,gregText,()=> 'الأربعاء',{school:'مدرسة اختبار',sem12:1},async()=>{throw Error('fixture without logo')},'#176b60','#edf5f1');
   const pages=await render({official14:'ledger',person:{name:'معلم تجريبي'},events:Array.from({length:25},()=>({date:'2026-12-16',status:'غياب'})),late:[{date:'2026-12-16',minutes:10,type:'تأخر'}]});
   return {pages:pages.map(p=>p.raster14.slice(0,10)),calls,hijri:isoText('2026-12-16'),greg:gregText('2026-12-16')};
  }finally{CanvasRenderingContext2D.prototype.fillText=original}
 },{dateCode,renderer});
 expect(result.pages.length).toBeGreaterThan(1);
 expect(result.pages.every(p=>p.startsWith('/9j/'))).toBe(true);
 expect(result.calls.filter(c=>c.t==='بسم الله الرحمن الرحيم')).toHaveLength(result.pages.length);
 for(const value of [result.hijri,result.greg]){const dates=result.calls.filter(c=>c.t===value);expect(dates).toHaveLength(26);expect(dates.every(c=>c.direction==='ltr')).toBe(true)}
});
