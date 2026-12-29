'use strict';
// Only official, school-scoped administrative documents default to supervisor view.
// Private account/family/student documents and fallback attendance keep their prior scope.
const managerPrivate=r=>r?.cleanDocument?.kind==='exam'&&['grade-adjustment','excused-absence'].includes(r.cleanDocument.fields?.examKind);
const native=/^v5-(?:meeting|editorial|native)-[a-f0-9]{64}$/;
function official(r){
 return !!r&&!managerPrivate(r)&&!r.student&&!r.paperAttendance&&!r.appreciation&&Array.isArray(r.slots)&&r.slots.length>0&&r.slots.every(s=>['manager','teacher'].includes(s.role))&&
   (r.cleanDocument?.schema===1?!!r.approval:(native.test(r.id)||r.accountability?.schema===1||r.formalCancellation?.schema===1||r.waitingReissue?.schema===1||!!r.source?.templateId));
}
function mode(r){
 if(managerPrivate(r)||r.supervisorVisibility==='hidden')return 'hidden';
 if(r.supervisorVisibility==='school'&&official(r))return 'school';
 if(r.supervisorVisibility==='explicit'||Object.hasOwn(r,'readGrants'))return 'explicit';
 return official(r)?'school':'explicit';
}
function canRead(a,r){
 if(a.role!=='supervisor'||mode(r)==='hidden'||(r.supervisorExclusions||[]).includes(a.id))return false;
 return r.slots.some(s=>s.role==='supervisor'&&s.account===a.id)||(r.readGrants||[]).some(g=>g.account===a.id)||mode(r)==='school';
}
function setGrant(r,account,enabled,by,at){if(managerPrivate(r)&&enabled)throw Object.assign(Error('Private manager review'),{status:403});
 const next={...r,supervisorVisibility:mode(r),readGrants:(r.readGrants||[]).filter(g=>g.account!==account),supervisorExclusions:(r.supervisorExclusions||[]).filter(id=>id!==account)};
 if(enabled){if(next.supervisorVisibility==='hidden')next.supervisorVisibility='explicit';next.readGrants.push({account,by,at});}
 else next.supervisorExclusions.push(account);
 return next;
}
function setMode(r,visibility){if(managerPrivate(r)&&visibility!=='hidden')throw Object.assign(Error('Private manager review'),{status:403});
 if(!['school','explicit','hidden'].includes(visibility))throw Object.assign(Error('Invalid visibility'),{status:400});
 if(visibility==='school'&&!official(r))throw Object.assign(Error('This record requires explicit supervisor selection'),{status:403});
 if(visibility==='hidden'&&r.slots.some(s=>s.role==='supervisor'&&!s.ink))throw Object.assign(Error('Resolve an outstanding supervisor signature before hiding'),{status:409});
 return {...r,supervisorVisibility:visibility,...(visibility==='hidden'?{readGrants:[],supervisorExclusions:[...new Set([...(r.supervisorExclusions||[]),...r.slots.filter(s=>s.role==='supervisor').map(s=>s.account)])]}:{})};
}
function title(r){if(r.cleanDocument?.title)return r.cleanDocument.title;if(r.accountability)return 'مساءلة غياب معلم';if(r.paperAttendance)return 'الحضور عند تعطل حضوري';const t=String(r.body||'').split('\n')[0].trim();return t.slice(0,160)||'مستند مدرسي';}
module.exports={official,mode,canRead,setGrant,setMode,title};
