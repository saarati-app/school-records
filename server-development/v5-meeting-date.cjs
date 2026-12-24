'use strict';
// Display-only date representation; stored body/approval digests remain ISO.
const zone='Asia/Riyadh',iso=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
const parts=(value,calendar,numberingSystem='arab')=>Object.fromEntries(new Intl.DateTimeFormat('en-GB',{calendar,numberingSystem,timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(value).map(x=>[x.type,x.value]));
function numeric(value,calendar){const {year,month,day}=parts(value,calendar);return [year,month,day].join('/')}
function dates(value){if(!iso(value))return null;const day=new Date(value+'T12:00:00Z');return {hijri:numeric(day,'islamic-umalqura'),gregorian:numeric(day,'gregory')}}
const htmlDate=value=>{const p=dates(value);return p?'<bdi dir="ltr">'+p.hijri+'</bdi> هـ / <bdi dir="ltr">'+p.gregorian+'</bdi> م':null};
function htmlTimestamp(value){const d=new Date(value);if(!Number.isFinite(d.getTime()))return '—';const {year,month,day}=parts(d,'gregory','latn'),time=new Intl.DateTimeFormat('en-GB',{numberingSystem:'arab',timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d);return htmlDate([year,month,day].join('-'))+' · <bdi dir="ltr">'+time+'</bdi>'}
module.exports={dates,htmlDate,htmlTimestamp};
