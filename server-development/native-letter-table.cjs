'use strict';
const {rawScopeMatches}=require('./raw-semantic-scope.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const MAX_ROWS=20,MAX_COLS=6,MAX_CELL=180,MAX_TEXT=6000,MAX_SIGN=12;
const displayName=(x,fallback)=>typeof x==='string'&&x.trim()&&x.length<=180?x.trim():fallback;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
function normalize(table){
 if(!table||table.version!==1||!Array.isArray(table.rows)||!table.rows.length||table.rows.length>MAX_ROWS)fail(400,'Invalid letter table rows');
 const cols=table.rows[0]?.length;if(!Number.isInteger(cols)||cols<1||cols>MAX_COLS)fail(400,'Invalid letter table columns');
 let chars=0,signs=0;
 const rows=table.rows.map(row=>{if(!Array.isArray(row)||row.length!==cols)fail(400,'Invalid letter table layout');return row.map(cell=>{
  if(!cell||typeof cell.text!=='string'||cell.text.length>MAX_CELL||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(cell.text))fail(400,'Invalid table cell text');
  const text=cell.text.replace(/\r\n?/g,'\n');chars+=text.length;
  if(!cell.signer)return {text};
  const s=cell.signer;if(!id(s.account)||!['manager','teacher','supervisor'].includes(s.role)||s.role==='teacher'&&!id(s.sourceStaff)||s.role!=='teacher'&&s.sourceStaff!==undefined||s.role==='supervisor'&&s.account.startsWith('supervisor-shared-'))fail(400,'Invalid personal signer');
  signs++;return {text,signer:{role:s.role,account:s.account,...(s.role==='teacher'?{sourceStaff:s.sourceStaff}:{})}};
 })});
 if(chars>MAX_TEXT||signs>MAX_SIGN)fail(400,'Letter table content limit');
 if(!rows.flat().some(c=>c.text.trim()||c.signer))fail(400,'Letter table is empty');
 return {version:1,rows};
}
function tableSlots(table,manager){
 const slots=[{id:'manager',role:'manager',account:manager}];
 normalize(table).rows.forEach((row,i)=>row.forEach((cell,j)=>{if(cell.signer)slots.push({id:'cell-'+(i+1)+'-'+(j+1),role:cell.signer.role,account:cell.signer.account})}));
 return slots;
}
async function validateSigners(c,a,table){
 const all=normalize(table).rows.flat().map(x=>x.signer).filter(Boolean);
 for(const s of all){
  if(s.role==='manager'&&s.account!==a.id)fail(403,'Manager signs only from own account');
  const q=await c.query('SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role=$3 AND active=true FOR SHARE',[s.account,a.school,s.role]);
  if(!q.rowCount)fail(404,'Signer account unavailable');
  if(s.role==='teacher'){
   const q=await c.query('SELECT account FROM hani_staff_account_bindings WHERE school=$1 AND source_staff_id=$2 AND account=$3',[a.school,s.sourceStaff,s.account]);
   if(!q.rowCount)fail(409,'Teacher account binding changed');
  }
  if(s.role==='teacher'||s.role==='supervisor'){
   const q=await c.query('SELECT 1 FROM hani_sign_credentials WHERE account=$1 FOR SHARE',[s.account]);if(!q.rowCount)fail(409,'Personal portal account not provisioned');
  }
 }
}
async function verifyRecord(c,a,record){
 if(!/^v5-native-[a-f0-9]{64}$/.test(record.id))return;
 const raw=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[a.school])).rows[0]?.payload;
 const number=(await c.query('SELECT creator,number::text FROM hani_document_numbers WHERE school=$1 AND reference=$2',[a.school,record.id])).rows[0];
 if(number&&(number.creator!==a.id||record.transactionNumber&&String(number.number)!==String(record.transactionNumber))||record.transactionNumber&&!number)fail(409,'Native letter transaction identity conflict');
 const letter=rawScopeMatches(raw,a.id,record.id,['letters'],number?.number??record.transactionNumber)?.row;
 if(letter?.transactionNumber&&!number)fail(409,'Native letter transaction identity conflict');
 if(letter?.assignment&&letter.letterIdentityVersion===1){
  if(!letter.transactionNumber||letter.cancelled2026)fail(409,'Assignment not issued or cancelled');
  const staff=(raw?.staff||[]).filter(s=>String(s.id)===String(letter.teacher));if(staff.length!==1)fail(409,'Assigned teacher source unavailable');
  const bound=await c.query("SELECT b.account FROM hani_staff_account_bindings b JOIN hani_sign_accounts a ON a.id=b.account AND a.school=b.school JOIN hani_sign_credentials k ON k.account=a.id WHERE b.school=$1 AND b.source_staff_id=$2 AND a.role='teacher' AND a.active=true FOR SHARE OF a,k",[a.school,String(letter.teacher)]);
  if(bound.rowCount!==1)fail(409,'Assigned teacher account binding changed');
  if(!record.source||record.slots.length!==2||record.slots[0].id!=='manager'||record.slots[0].role!=='manager'||record.slots[0].account!==a.id||record.slots[1].id!=='teacher'||record.slots[1].role!=='teacher'||record.slots[1].account!==bound.rows[0].account)fail(409,'Assigned teacher slots no longer match issued letter');
  if(record.source.positions.length!==2||!['manager','teacher'].every(id=>record.source.positions.some(p=>p.slot===id)))fail(409,'Assignment signature positions missing');
  if(record.source.letterSigningVersion===2){
   const date=record.source.positions.find(p=>p.slot==='teacher')?.signedDate;
   if(!date||!['x','y','w','h'].every(k=>Number.isFinite(date[k]))||date.x<0||date.y<0||date.w<.1||date.w>.25||date.h<.01||date.h>.05||date.x+date.w>1||date.y+date.h>1)fail(400,'Invalid assignment signing date position');
   record.source.letterSigners=[{slot:'manager',name:displayName(raw.director,'مدير المدرسة')},{slot:'teacher',name:displayName(staff[0].name,'المعلم المكلف')}];
  }
  return;
 }
 if(!letter?.tableV1){if(record.source?.letterSigningVersion===2)fail(409,'Modern letter source requires issued canonical letter');return;}
 if(letter.assignment||!letter.centralLetterHash||!letter.transactionNumber||letter.cancelled2026)fail(409,'Letter not issued or cancelled');
 const t=normalize(letter.tableV1);await validateSigners(c,a,t);
 const slots=tableSlots(t,a.id);
 if(!record.source||record.slots.length!==slots.length||slots.some((s,i)=>record.slots[i].id!==s.id||record.slots[i].role!==s.role||record.slots[i].account!==s.account))fail(409,'Signer cells no longer match issued letter');
 if(record.source.letterSigningVersion===2){const teacherSources=new Map(t.rows.flatMap((row,i)=>row.map((cell,j)=>['cell-'+(i+1)+'-'+(j+1),cell.signer?.sourceStaff])));record.source.letterSigners=slots.map(slot=>({slot:slot.id,name:slot.role==='manager'?displayName(raw.director,'مدير المدرسة'):slot.role==='teacher'?displayName((raw.staff||[]).find(s=>String(s.id)===String(teacherSources.get(slot.id)))?.name,'المعلم'):'المشرف التربوي'}));}
 const positions=record.source.positions;
 if(slots.some(s=>!positions.some(p=>p.slot===s.id)))fail(409,'Signature cell position missing');
 for(let i=0;i<positions.length;i++)for(let j=i+1;j<positions.length;j++){const x=positions[i],y=positions[j];if(x.page===y.page&&x.x<y.x+y.w&&y.x<x.x+x.w&&x.y<y.y+y.h&&y.y<x.y+x.h)fail(400,'Overlapping signature cells');}
}
module.exports={normalize,tableSlots,validateSigners,verifyRecord};
