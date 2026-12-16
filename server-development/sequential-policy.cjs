'use strict';
// Isolated PostgreSQL-ready policy model; actor identity must come from authenticated server session.
const {createHash}=require('node:crypto');
const clone=x=>JSON.parse(JSON.stringify(x));
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const hash=x=>createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const roles=new Set(['manager','teacher','supervisor','parent','student']);
const validInk=v=>v&&v.version===1&&Array.isArray(v.strokes)&&v.strokes.length>0&&v.strokes.length<=100&&v.strokes.every(s=>s&&Number.isFinite(s.width)&&s.width>0&&s.width<=1&&Array.isArray(s.points)&&s.points.length>0&&s.points.length<=12000&&s.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1)))&&v.strokes.reduce((a,s)=>a+s.points.length,0)<=12000;
function access(a,r){if(!a||!a.id||!roles.has(a.role)||!a.school||a.school!==r.school)fail(403,'Forbidden');}
function manager(a,r){access(a,r);if(a.role!=='manager')fail(403,'Manager only');}
function revision(r,expected){if(r.version!==expected)fail(409,'Revision conflict');}
function create(a,id,body,slots){if(!a||a.role!=='manager'||!a.school||!a.id)fail(403,'Manager only');if(typeof id!=='string'||!id||typeof body!=='string'||!body.trim()||!Array.isArray(slots)||!slots.length||slots.length>100||slots.some(s=>!s||typeof s.id!=='string'||!s.id||typeof s.account!=='string'||!s.account||!roles.has(s.role))||new Set(slots.map(s=>s.id)).size!==slots.length)fail(400,'Invalid record');return {id,school:a.school,body,slots:slots.map(s=>({id:s.id,account:s.account,role:s.role,ink:null})),version:1,approval:null,history:[]};}
function sign(a,r,expected,slot,ink,method='remote',size=1){access(a,r);revision(r,expected);if(r.approval)fail(409,'Approved record locked');const i=r.slots.findIndex(s=>!s.ink);if(i<0||r.slots[i].id!==slot)fail(409,'Wrong signing stage');const s=r.slots[i];if(s.account!==a.id||s.role!==a.role)fail(403,'Wrong signer');if(!validInk(ink))fail(400,'Invalid vector ink');if(!['remote','in-person'].includes(method)||!Number.isFinite(size)||size<.25||size>1)fail(400,'Invalid signing options');const n=clone(r);n.slots[i].ink=clone(ink);n.slots[i].signedBy=a.id;n.slots[i].method=method;n.slots[i].size=size;n.slots[i].signedAt=new Date().toISOString();n.version++;return n;}
function verify(r){return !!r.approval&&r.approval.digest===hash([r.body,r.slots]);}
function approve(a,r,expected){manager(a,r);revision(r,expected);if(r.approval||r.slots.some(s=>!validInk(s.ink)))fail(409,'Not ready');const n=clone(r);n.approval={by:a.id,at:new Date().toISOString(),digest:hash([r.body,r.slots])};n.version++;return n;}
function reopen(a,r,expected,reason){manager(a,r);revision(r,expected);if(!verify(r)||typeof reason!=='string'||!reason.trim())fail(400,'Approval and reason required');const n=clone(r),snapshot=clone(r);delete snapshot.history;n.history.push({reason:reason.trim(),by:a.id,at:new Date().toISOString(),snapshot});n.approval=null;n.slots=n.slots.map(s=>({id:s.id,account:s.account,role:s.role,ink:null}));n.version++;return n;}
function edit(a,r,expected,body){manager(a,r);revision(r,expected);if(r.approval)fail(409,'Approved record locked');if(typeof body!=='string'||!body.trim())fail(400,'Invalid body');const n=clone(r);if(n.body!==body){n.body=body;n.slots=n.slots.map(s=>({id:s.id,account:s.account,role:s.role,ink:null}));n.version++;}return n;}
module.exports={create,sign,approve,reopen,edit,verify};
