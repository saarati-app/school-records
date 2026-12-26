'use strict';
// National / civil identity data is never a general school snapshot field.
// Keep stable internal account/source IDs and non-identity fields intact.
const aliases=new Set([
 'civilid','civilnumber','civilno','civilidnumber','nationalid','nationalidnumber','nationalnumber','nationalno',
 'identitynumber','identityno','identitycardnumber','idcardnumber','idnumber','studentnationalid','teachernationalid',
 'studentcivilid','teachercivilid','staffcivilid','studentidnumber','teacheridnumber',
 'رقمالهوية','رقمالهويةالوطنية','السجلالمدني','رقمالسجلالمدني','رقمالبطاقة','رقمبطاقةالاحوال'
]);
const normalized=k=>String(k).normalize('NFKC').toLocaleLowerCase('en-US').replace(/[\p{P}\p{Z}\p{M}]/gu,'');
function isPrivateIdentityKey(key){const name=normalized(key);return aliases.has(name)||aliases.has(name.replace(/أ|إ|آ/g,'ا'))}
function withoutIdentity(value){
 if(Array.isArray(value))return value.map(withoutIdentity);
 if(!value||typeof value!=='object')return value;
 const proto=Object.getPrototypeOf(value);if(proto!==Object.prototype&&proto!==null)return value;
 // JSON snapshots only, never mutate data read from DB or held for immutable history.
 const out=Object.create(null);
 for(const [k,v] of Object.entries(value)){
  if(isPrivateIdentityKey(k)||k==='civilIdPresent'||k==='nationalIdPresent')continue;
  out[k]=withoutIdentity(v);
 }
 return out;
}
function publicLegacyResult(result){if(!result||typeof result!=='object')return result;return withoutIdentity(result)}
function cleanLegacyWrite(input){if(!input||typeof input!=='object'||Array.isArray(input))return input;return withoutIdentity(input)}
module.exports={isPrivateIdentityKey,withoutIdentity,publicLegacyResult,cleanLegacyWrite};
