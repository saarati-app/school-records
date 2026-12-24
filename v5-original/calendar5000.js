(()=>{'use strict';const arN=n=>String(n).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]);const iso=(y,m,d)=>schoolDate4991.isoFromHijri(y,m,d);const parts=d=>schoolDate4991.dateDisplay(d,'islamic-umalqura').replace(/[٠-٩]/g,x=>'٠١٢٣٤٥٦٧٨٩'.indexOf(x)).split('/').map(Number);function pick(value,commit){let [y,m]=parts(value||today());const dlg=document.createElement('dialog');dlg.dir='rtl';dlg.setAttribute('aria-label','اختيار التاريخ الهجري');dlg.style.cssText='width:min(420px,94vw);border:0;border-radius:20px;padding:18px';document.body.append(dlg);dlg.onclose=()=>dlg.remove();const render=()=>{dlg.replaceChildren();let top=document.createElement('div');top.style.cssText='display:flex;align-items:center;justify-content:space-between';function b(t,fn){let x=document.createElement('button');x.type='button';x.textContent=t;x.onclick=fn;return x}function shift(v){m+=v;if(m===13){y++;m=1}if(m===0){y--;m=12}render()}top.append(b('السابق',()=>shift(-1)),document.createTextNode(arN(m)+' / '+arN(y)+' هـ'),b('التالي',()=>shift(1)));dlg.append(top);let g=document.createElement('div');g.style.cssText='display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px;text-align:center;margin:12px 0';for(let d of ['أحد','اثن','ثلا','أرب','خمي','جمع','سبت']){let x=document.createElement('small');x.textContent=d;g.append(x)}let first=iso(y,m,1);for(let i=0;i<new Date(first+'T12:00:00').getDay();i++)g.append(document.createElement('span'));for(let d=1;d<=30;d++){let v;try{v=iso(y,m,d)}catch{break}let x=b(arN(d),()=>{commit(v);dlg.close()});x.dataset.iso=v;x.setAttribute('aria-label',schoolDate4991.dateDisplay(v,'islamic-umalqura')+' هجري');x.style.padding='8px 0';if(v===value)x.className='primary';g.append(x)}dlg.append(g,b('إلغاء',()=>dlg.close()))};render();dlg.showModal()}window.schoolCalendar5000=Object.freeze({pick});function decorate(){let hi=document.querySelector('#hijInput4933'),date=document.querySelector('#editor [name=date]'),mode=document.querySelector('#calendar4933');if(hi&&date&&mode&&!hi.dataset.calendar5000){hi.dataset.calendar5000='1';hi.readOnly=true;hi.inputMode='none';const update=()=>{if(!date.value)return;hi.value=schoolDate4991.dateDisplay(date.value,'islamic-umalqura');hi.setCustomValidity('');let o=document.querySelector('#dual4933');if(o)o.textContent=day(date.value)+' — '+hi.value+' هـ — '+schoolDate4991.dateDisplay(date.value,'gregory')+' م'};hi.onclick=()=>pick(date.value,v=>{date.value=v;date.dispatchEvent(new Event('change',{bubbles:true}));update()});mode.addEventListener('change',update);date.addEventListener('change',update);update()}for(let b of document.querySelectorAll('.ops91date button')){if(b.dataset.calendar5000)continue;let input=b.closest('.ops91date')?.previousElementSibling;if(!input?.matches('input[type=date]'))continue;b.dataset.calendar5000='1';b.onclick=()=>pick(input.value,v=>{if((input.min&&v<input.min)||(input.max&&v>input.max)){alert('التاريخ خارج المجال المسموح');return}input.value=v;input.dispatchEvent(new Event('change',{bubbles:true}));input.dispatchEvent(new Event('input',{bubbles:true}))})}}const old=draw;draw=function(){old();decorate()};decorate()})();
// V5 owner-requested addition: use the existing central sequential-signing engine.
// Keep all original V5 record screens, drawing and storage untouched.
(()=>{'use strict';
 const id='v5-sequential-entry',url='/hani-sequential-ui.html?portal=1&v5=1';
 function addEntry(){
  if(route!=='all13')return;
  const app=document.getElementById('app');
  if(!app||app.querySelector('#'+id))return;
  const button=document.createElement('button');
  button.id=id;button.type='button';button.className='tile';
  button.innerHTML='<span class="ico">✍</span><b>التوقيع التتابعي</b><small>إرسال المستندات ومتابعة التوقيعات والاعتماد</small>';
  button.addEventListener('click',()=>location.assign(url));
  (app.querySelector('.grid')||app).append(button);
 }
 const previous=draw;draw=function(){previous();addEntry()};addEntry();
})();

// V5 timetable entry replaces the former timetable display, not attendance data.
(()=>{'use strict';const previousGo=go;go=function(r){if(r==='assign20'){const source=route==='staffForm'&&draft?.id&&db.staff.some(x=>String(x.id)===String(draft.id))?String(draft.id):null;if(!source){alert('احفظ بيانات المعلم واربط حسابه أولًا.');return}(window.HaniViewGuard?.navigate||location.assign.bind(location))('/hani-v5-timetable.html?sourceStaff='+encodeURIComponent(source)+'&assignMatrix=1');return}if(r==='schedule'){(window.HaniViewGuard?.navigate||location.assign.bind(location))('/hani-v5-timetable.html');return}return previousGo(r)};})();

 // Approved Hodoor exception record: a direct entry in the same V5 workspace.
 (()=>{'use strict';
  const id='v5-paper-attendance-entry',url='/hani-sequential-ui.html?portal=1&paper=1';
  const openPaper=window.HaniOpenPaperAttendance||=(anchor=>{if(document.getElementById('hani-paper-attendance-dialog'))return;const dlg=document.createElement('dialog');dlg.id='hani-paper-attendance-dialog';dlg.dir='rtl';dlg.setAttribute('aria-label','تعطل حضوري للمعلم');dlg.style.cssText='box-sizing:border-box;width:min(1120px,96vw);max-width:96vw;height:min(92dvh,960px);max-height:92dvh;padding:0;border:0;border-radius:16px;overflow:hidden;background:#fff;color:#173e32;overscroll-behavior:contain';const shell=document.createElement('div');shell.style.cssText='display:flex;flex-direction:column;height:100%;min-height:0';const header=document.createElement('div');header.style.cssText='display:flex;align-items:center;justify-content:space-between;padding:8px 14px;flex:0 0 auto;background:#ecf5ef';const title=document.createElement('strong');title.textContent='تعطل حضوري للمعلم';const close=document.createElement('button');close.type='button';close.textContent='إغلاق';header.append(title,close);const frame=document.createElement('iframe');frame.title='سجل تعطل حضوري للمعلم';frame.style.cssText='display:block;width:100%;flex:1;min-height:0;border:0;background:white;overscroll-behavior:contain';const target=new URL(url+'&embed=1',location.origin);window.HaniAcademicTerm?.applyURL?.(target);frame.src=target.pathname+target.search;const tryClose=()=>{try{if(frame.contentWindow?.HaniPaperEmbeddedCanClose?.()===false)return}catch{}dlg.close()};close.onclick=tryClose;dlg.addEventListener('cancel',e=>{e.preventDefault();tryClose()});dlg.addEventListener('close',()=>{frame.remove();dlg.remove();anchor?.focus({preventScroll:true})},{once:true});shell.append(header,frame);dlg.append(shell);document.body.append(dlg);dlg.showModal();});
  function addPaperEntry(){
   if(!['other-files','all13'].includes(route))return;
   const app=document.getElementById('app');if(!app||app.querySelector('#'+id))return;
   const placement=db.registry497?.cardPlacement?.['paper-attendance'];if(route==='other-files'&&placement?.destination&&!(placement.destination===placement.origin&&['home','other-files'].includes(placement.origin)))return;
   const button=document.createElement('button');button.id=id;button.type='button';button.className='tile';
   button.innerHTML='<span class="ico">✓</span><b>تعطل حضوري للمعلم</b><small>إثبات الحضور والانصراف والتوقيع</small>';
   button.onclick=()=>openPaper(button);
   const existing=app.querySelector('#v5-sequential-entry');
   if(existing)existing.after(button);else (route==='other-files'?app.querySelector('#hani-other-files-page .grid'):app.querySelector('.grid')||app)?.append(button);
  }
  const previous=draw;draw=function(){previous();addPaperEntry()};addPaperEntry();
 })();

// The general roster/timetable has no assignment editor; enter via saved teacher profile.
(()=>{const previous=draw;const clean=()=>{for(const button of document.querySelectorAll('#app [data-go="assign20"]'))button.remove();};draw=function(){previous();clean()};clean()})();
