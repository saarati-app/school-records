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
