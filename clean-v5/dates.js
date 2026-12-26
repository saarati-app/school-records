// Display contract: Riyadh civil date, Umm al-Qura, numeric month on every engine.
// Logical input/API ISO values are unchanged. Visible date runs are year/month/day LTR
// so their physical Arabic reading order is day (right), month, year (left).
const TZ='Asia/Riyadh', arab=s=>String(s).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]), ascii=s=>String(s??'').replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)-(d>='۰'?0x6f0:0x660)));
const numeric=s=>/^\d+$/.test(ascii(s))?Number(ascii(s)):NaN;
const namedMonths=[
 /^(muharram|moharram|المحرم|محرم)$/i,/^(safar|صفر)$/i,
 /^(rab[iī][^a-z]*[a-z]*[\s-]*(i|1|awwal)|ربيع الأول|ربيع الاول)$/i,
 /^(rab[iī][^a-z]*[a-z]*[\s-]*(ii|2|thani|akhir)|ربيع الآخر|ربيع الاخر|ربيع الثاني)$/i,
 /^(jumada[\s-]*(i|1|awwal)|جمادى الأولى|جمادى الاولى)$/i,
 /^(jumada[\s-]*(ii|2|thani|akhir)|جمادى الآخرة|جمادى الاخرة|جمادى الثانية)$/i,
 /^(rajab|رجب)$/i,/^(sha[’'ʻ]?ban|shaban|شعبان)$/i,/^(ramadan|رمضان)$/i,
 /^(shawwal|شوال)$/i,/^(dhu[\s-]*(al[\s-]*)?qi[’'ʻ]?dah|ذو القعدة|ذي القعدة)$/i,
 /^(dhu[\s-]*(al[\s-]*)?hijjah|ذو الحجة|ذي الحجة)$/i
];
const formats=new Map();
function formatter(locale,calendar){const key=locale+'|'+calendar;if(!formats.has(key))formats.set(key,new Intl.DateTimeFormat(locale,{calendar,numberingSystem:'latn',year:'numeric',month:'2-digit',day:'2-digit',timeZone:TZ}));return formats.get(key)}
export function calendarParts(value,calendar='islamic-umalqura'){
 const date=value instanceof Date?value:new Date(value+'T12:00:00Z');if(!Number.isFinite(date.getTime()))throw Error('تاريخ غير صالح');
 let fallback=null;
 for(const locale of ['en-GB','en-US','ar-SA']){
  const fmt=formatter(locale,calendar);if(fmt.resolvedOptions().calendar!==calendar)continue;
  const p=Object.fromEntries(fmt.formatToParts(date).map(x=>[x.type,x.value])),year=numeric(p.year),day=numeric(p.day);let month=numeric(p.month);
  if(!Number.isInteger(year)||!Number.isInteger(day)||day<1||day>31)continue;
  const result=m=>({year:String(year),month:String(m).padStart(2,'0'),day:String(day).padStart(2,'0')});
  if(Number.isInteger(month)&&month>=1&&month<=12)return result(month);
  if(calendar==='islamic-umalqura'){month=namedMonths.findIndex(r=>r.test(String(p.month).trim()))+1;if(month>0)fallback=result(month)}
 }
 if(fallback)return fallback;
 throw Error('تعذر قراءة التاريخ الرقمي');
}
export function displayDate(value,calendar='islamic-umalqura'){const p=calendarParts(value,calendar);return arab([p.year,p.month,p.day].join('/'))}
export function isolatedDate(value,calendar='islamic-umalqura'){return '\u2066'+displayDate(value,calendar)+'\u2069 '+(calendar==='gregory'?'م':'هـ')}
export function hijriInput(value){if(!value)return '';const p=calendarParts(value);return [p.day,p.month,p.year].join('/')}
export function todayISO(now=new Date()){const p=calendarParts(now,'gregory');return [p.year,p.month,p.day].join('-')}

const schoolMonths=['محرم','صفر','ربيع الأول','ربيع الآخر','جمادى الأولى','جمادى الآخرة','رجب','شعبان','رمضان','شوال','ذو القعدة','ذو الحجة'];
const weekNames=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
export const validISO=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;
export const dateShift=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
export const weekday=d=>new Date(d+'T12:00:00Z').getUTCDay();
export const schoolDay=d=>validISO(d)&&weekday(d)<5;
export const dayName=d=>validISO(d)?weekNames[weekday(d)]:'';
export function schoolDateDefault(value=todayISO(),bounds=null){return schoolDay(value)&&(!bounds?.from||value>=bounds.from)&&(!bounds?.to||value<=bounds.to)?value:''}
const node=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt)n.textContent=txt;if(cls)n.className=cls;return n};
const btn=(txt,fn)=>{const b=node('button',txt,'btn');b.type='button';b.onclick=fn;return b};
const monthStart=d=>dateShift(d,1-Number(calendarParts(d).day));
function nextMonth(d,dir){if(dir<0)return monthStart(dateShift(d,-1));for(let n=29;n<=30;n++){const x=dateShift(d,n);if(Number(calendarParts(x).day)===1)return x}throw Error('تعذر قراءة الشهر الهجري')}
export function schoolDatePicker({value='',label='التاريخ',min=null,max=null,optional=false,allowWeekend=false,onChange=null,signal=null}={}){
 const root=node('div',null,'school-date-picker'),input=node('input'),control=btn('',open),hint=node('small',null,'school-date-hint'),caption=node('span',label,'school-date-caption');input.type='hidden';input.setAttribute('aria-label',label+' (ISO)');control.classList.add('school-date-control');control.setAttribute('aria-label',label+' — اختيار التاريخ الهجري');control.setAttribute('aria-haspopup','dialog');
 let picked='',dialog=null;
 function eligible(d){return validISO(d)&&(allowWeekend||schoolDay(d))&&(!min||d>=min)&&(!max||d<=max)}
 function paint(){input.value=picked;control.replaceChildren();const weekdayPart=node('strong',picked?dayName(picked):'اختر التاريخ','school-date-weekday');const numericPart=node('bdi',picked?isolatedDate(picked):'هجري','school-date-number');numericPart.dir='ltr';control.append(weekdayPart,numericPart);control.dataset.date=picked;control.dataset.value=picked;hint.textContent=picked?'الميلادي: '+isolatedDate(picked,'gregory'):schoolDay(todayISO())?'اختر تاريخًا من التقويم الهجري.':'اليوم عطلة أسبوعية؛ اختر يوم دوام.';}
 function set(v,notify=false){picked=eligible(v)?v:'';paint();if(notify){input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));onChange?.(picked)}}
 function open(){if(control.disabled||dialog?.open)return;const d=node('dialog',null,'school-hijri-calendar');dialog=d;const title=node('h2','اختيار '+label),nav=node('div',null,'school-calendar-nav'),grid=node('div',null,'school-calendar-grid'),monthText=node('strong'),back=btn('السابق',()=>move(-1)),forward=btn('التالي',()=>move(1)),foot=node('div',null,'school-calendar-footer');back.setAttribute('aria-label','الشهر السابق');forward.setAttribute('aria-label','الشهر التالي');nav.append(back,monthText,forward);foot.append(btn('إلغاء',()=>d.close()));if(optional)foot.append(btn('مسح التاريخ',()=>{set('',true);d.close()}));d.append(title,nav,grid,foot);
  const now=todayISO(),seed=picked||(min&&now<min?min:max&&now>max?max:now);let start=monthStart(seed);
  function move(dir){start=nextMonth(start,dir);render()}
  function render(){const p=calendarParts(start),next=nextMonth(start,1);monthText.textContent=schoolMonths[Number(p.month)-1]+' '+arab(p.year)+' هـ';grid.replaceChildren();for(const name of weekNames)grid.append(node('small',name,'school-calendar-dow'));for(let n=0;n<weekday(start);n++)grid.append(node('span'));for(let iso=start;iso<next;iso=dateShift(iso,1)){const x=calendarParts(iso),b=btn(arab(Number(x.day)),()=>{set(iso,true);d.close()});b.dataset.date=iso;b.disabled=!eligible(iso);b.classList.add('school-calendar-day');if(iso===now)b.classList.add('today');b.setAttribute('aria-pressed',String(iso===picked));b.setAttribute('aria-label',dayName(iso)+' '+arab(Number(x.day))+' '+schoolMonths[Number(x.month)-1]+', '+arab(x.year));grid.append(b)}back.disabled=!!min&&start<=min;forward.disabled=!!max&&next>max;}
  d.addEventListener('close',()=>{d.remove();dialog=null;if(control.isConnected)control.focus()},{once:true});document.body.append(d);render();d.showModal();
 }
 root.append(caption,control,input,hint);set(value);signal?.addEventListener('abort',()=>dialog?.close(),{once:true});
 Object.defineProperty(root,'value',{get:()=>picked,set:v=>set(v)});
 Object.defineProperty(root,'disabled',{get:()=>control.disabled,set:v=>{control.disabled=!!v;if(v)dialog?.close()}});root.setAttribute('role','group');root.setAttribute('aria-label',label);
 return {root,input,control,get value(){return picked},setValue:set,valid:()=>optional&&!picked||eligible(picked),setDisabled:v=>{root.disabled=v}};
}
