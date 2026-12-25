'use strict';
// Account-owned reusable identity only. Never signs or changes a document.
const {inflateSync,deflateSync}=require('node:zlib');
const {validInk}=require('./sequential-policy.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const signature=b=>{if(b===null)return null;if(!validInk(b)||b.legacy===true||!b.strokes.some(s=>s.points.some((p,i)=>i&&Math.hypot(p[0]-s.points[0][0],p[1]-s.points[0][1])>.001))||b.strokes.some(s=>s.width>.1))fail(400,'ارسم توقيعًا واضحًا وصحيحًا.');return {version:1,legacy:false,strokes:b.strokes.map(s=>({width:s.width,points:s.points.map(p=>[p[0],p[1]])}))};};
const PNG=Buffer.from([137,80,78,71,13,10,26,10]),MAX=320000;
const crcTable=Array.from({length:256},(_,i)=>{let n=i;for(let k=0;k<8;k++)n=(n&1)?0xedb88320^(n>>>1):n>>>1;return n>>>0});
function crc(bytes){let n=0xffffffff;for(const b of bytes)n=crcTable[(n^b)&255]^(n>>>8);return (n^0xffffffff)>>>0;}
function chunk(name,data){const h=Buffer.alloc(8),tail=Buffer.alloc(4);h.writeUInt32BE(data.length);h.write(name,4,'ascii');tail.writeUInt32BE(crc(Buffer.concat([h.subarray(4),data])));return Buffer.concat([h,data,tail]);}
function safeStamp(value){
 if(value===null)return null;
 const invalid=()=>fail(400,'صورة الختم غير صالحة. اختر صورة PNG أو JPEG واضحة ثم أعد المحاولة.');
 if(!value||value.type!=='image/png'||typeof value.data!=='string'||value.data.length>Math.ceil(MAX/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(value.data))invalid();
 const bytes=Buffer.from(value.data,'base64');if(bytes.length>MAX||bytes.toString('base64')!==value.data||!bytes.subarray(0,8).equals(PNG))invalid();
 let pos=8,head=null,pieces=[],closed=false,pastData=false;
 while(pos<bytes.length){
  if(bytes.length-pos<12)invalid();const n=bytes.readUInt32BE(pos),end=pos+12+n;if(end>bytes.length||n>MAX)invalid();const name=bytes.subarray(pos+4,pos+8).toString('ascii'),data=bytes.subarray(pos+8,pos+8+n);
  if(!/^[A-Za-z]{4}$/.test(name)||crc(bytes.subarray(pos+4,pos+8+n))!==bytes.readUInt32BE(pos+8+n))invalid();
  if(!head){if(name!=='IHDR'||n!==13)invalid();head=Buffer.from(data);}
  else if(name==='IDAT'){if(pastData||!n)invalid();pieces.push(data);}
  else if(name==='IEND'){if(n||!pieces.length||end!==bytes.length)invalid();closed=true;break;}
  else {if(name[0]===name[0].toUpperCase())invalid();if(pieces.length)pastData=true;} // discard metadata; never preserve source EXIF, scripts, or profile chunks
  pos=end;
 }
 if(!head||!closed)invalid();const w=head.readUInt32BE(0),h=head.readUInt32BE(4),color=head[9];if(w<8||h<8||w>1000||h>1000||head[8]!==8||![2,6].includes(color)||head[10]!==0||head[11]!==0||head[12]!==0)invalid();
 const stride=1+w*(color===2?3:4),length=stride*h;let raw;
 try{raw=inflateSync(Buffer.concat(pieces),{maxOutputLength:length});}catch{invalid();}
 if(raw.length!==length)invalid();for(let row=0;row<h;row++)if(raw[row*stride]>4)invalid();
 const canonical=Buffer.concat([PNG,chunk('IHDR',head),chunk('IDAT',deflateSync(raw,{level:6})),chunk('IEND',Buffer.alloc(0))]);if(canonical.length>MAX)invalid();return canonical;
}
function dto(row){return row?{revision:row.revision,signature:row.signature,stamp:row.stamp_png?{type:'image/png',data:row.stamp_png.toString('base64')}:null,updatedAt:row.updated_at}:{revision:0,signature:null,stamp:null,updatedAt:null};}
function open(pool){
 async function tx(session,fn){const c=await pool.connect();try{await c.query('BEGIN');const a=(await c.query("SELECT id,school FROM hani_sign_accounts WHERE id=$1 AND role='manager' AND active FOR SHARE",[session?.id||''])).rows[0];if(!a)fail(403,'هذه الإعدادات خاصة بالمدير.');const ready=(await c.query("SELECT to_regclass('public.hani_manager_identity') IS NOT NULL AS present")).rows[0]?.present;if(!ready)fail(503,'إعداد التوقيع والختم غير متاح بعد.');const result=await fn(c,a);await c.query('COMMIT');return result;}catch(e){try{await c.query('ROLLBACK');}catch{}throw e;}finally{c.release();}}
 async function existing(c,a,lock=false){return (await c.query('SELECT revision,signature,stamp_png,updated_at FROM public.hani_manager_identity WHERE account=$1 AND school=$2'+(lock?' FOR UPDATE':''),[a.id,a.school])).rows[0]||null;}
 return {
  read:session=>tx(session,async(c,a)=>dto(await existing(c,a))),
  save:(session,b)=>tx(session,async(c,a)=>{
   if(!b||Object.keys(b).some(k=>!['expectedAccount','revision','signature','stamp'].includes(k))||b.expectedAccount!==a.id||!Number.isInteger(b.revision)||b.revision<0)fail(400,'راجع بيانات إعداد التوقيع والختم.');
   if(!Object.hasOwn(b,'signature')||!Object.hasOwn(b,'stamp'))fail(400,'يلزم تحديد حالة التوقيع والختم.');
   const current=await existing(c,a,true);if((current?.revision||0)!==b.revision)fail(409,'تغيرت إعدادات التوقيع والختم. أعد فتحها قبل الحفظ.');
   const ink=signature(b.signature),stamp=safeStamp(b.stamp);
   let result;if(current)result=await c.query("UPDATE public.hani_manager_identity SET revision=revision+1,signature=$3::jsonb,stamp_png=$4,updated_at=now() WHERE account=$1 AND school=$2 AND revision=$5 RETURNING revision,signature,stamp_png,updated_at",[a.id,a.school,ink?JSON.stringify(ink):null,stamp,b.revision]);
   else result=await c.query("INSERT INTO public.hani_manager_identity(account,school,revision,signature,stamp_png) VALUES($1,$2,1,$3::jsonb,$4) ON CONFLICT DO NOTHING RETURNING revision,signature,stamp_png,updated_at",[a.id,a.school,ink?JSON.stringify(ink):null,stamp]);
   if(result.rowCount!==1)fail(409,'تغيرت إعدادات التوقيع والختم. أعد فتحها قبل الحفظ.');return dto(result.rows[0]);
  })
 };
}
module.exports={open,safeStamp,signature};
