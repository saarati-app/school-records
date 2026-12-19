/* The V5 Umm al-Qura month grid, adapted to the central ledger's date inputs. */
'use strict';
(()=>{
 const fmt=new Intl.DateTimeFormat('en-GB-u-ca-islamic-umalqura-nu-latn',{
  timeZone:'Asia/Riyadh',day:'numeric',month:'numeric',year:'numeric'
 });
 const display=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura',{
  timeZone:'Asia/Riyadh',month:'long',year:'numeric'
 });
 const spoken=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura',{
  timeZone:'Asia/Riyadh',day:'numeric',month:'long',year:'numeric'
 });
 const num=new Intl.NumberFormat('ar-SA',{useGrouping:false});
 const oneDay=86400000, iso=ms=>new Date(ms).toISOString().slice(0,10);
 const parts=ms=>Object.fromEntries(fmt.formatToParts(ms).map(p=>[p.type,p.value]));
 const first=ms=>ms-(Number(parts(ms).day)-1)*oneDay;
 const today=()=>{
  const local=new Date(Date.now()+3*3600000).toISOString().slice(0,10);
  return Date.parse(local+'T12:00:00Z');
 };
 const dialog=document.getElementById('ledgerCalendar');
 const heading=document.getElementById('ledgerCalendarMonth');
 const grid=document.getElementById('ledgerCalendarDays');
 const label=document.getElementById('ledgerCalendarHeading');
 const back=document.getElementById('ledgerCalendarPrevious');
 const next=document.getElementById('ledgerCalendarNext');
 let target=null,trigger=null,month=0;
 const monthLength=()=>{
  const {month:m}=parts(month);
  for(let d=29;d<=30;d++)if(parts(month+d*oneDay).month!==m)return d;
  return 30;
 };
 function render(){
  heading.textContent=display.format(month);
  grid.replaceChildren();
  for(let i=0;i<new Date(month).getUTCDay();i++){
   const spacer=document.createElement('span');spacer.setAttribute('aria-hidden','true');grid.append(spacer);
  }
  const len=monthLength();
  for(let d=0;d<len;d++){
   const ms=month+d*oneDay,value=iso(ms);
   const b=document.createElement('button');b.type='button';b.textContent=num.format(d+1);
   b.dataset.date=value;b.setAttribute('aria-label',spoken.format(ms));
   b.setAttribute('aria-pressed',String(target?.value===value));
   b.disabled=!!((target?.min&&value<target.min)||(target?.max&&value>target.max));
   b.onclick=()=>{
    if(!target||target.disabled||target.closest('[hidden]'))return;
    if(target.value!==value){
     target.value=value;
     target.dispatchEvent(new Event('input',{bubbles:true}));
     target.dispatchEvent(new Event('change',{bubbles:true}));
    }
    dialog.close();
   };
   grid.append(b);
  }
  back.disabled=iso(month)<='1900-01-31';
  next.disabled=iso(month)>='2099-12-01';
 }
 back.onclick=()=>{month=first(month-oneDay);render()};
 next.onclick=()=>{month=first(month+monthLength()*oneDay);render()};
 document.getElementById('ledgerCalendarClose').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{if(trigger?.isConnected)trigger.focus();target=trigger=null});
 window.addEventListener('pagehide',()=>{if(dialog.open)dialog.close()});
 for(const button of document.querySelectorAll('[data-ledger-calendar]'))button.onclick=()=>{
  const input=document.getElementById(button.dataset.ledgerCalendar);if(!input||input.disabled)return;
  const date=Date.parse(input.value+'T12:00:00Z');
  month=first(Number.isFinite(date)&&input.value>='1900-02-01'&&input.value<='2099-12-31'?date:today());
  trigger=button;target=input;label.textContent=button.textContent;render();dialog.showModal();
  (grid.querySelector('[aria-pressed="true"]:not(:disabled)')||grid.querySelector('button:not(:disabled)')||back).focus();
 };
})();
