'use strict';
// Safe, explicit navigation from the static V5 shell to an isolated V6 origin.
// No credentials, school data, API requests or production defaults cross origins.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.HaniCentralLink=factory()})(globalThis,function(){
 const pages=new Set(['hani-portal.html','hani-sequential-ui.html','hani-attendance-ui.html','hani-teacher-followup.html','hani-parent-day.html','hani-messages.html','hani-student-history.html','hani-student-statistics.html','hani-timetable.html']);
 function target(config,page='hani-portal.html'){
  if(!config||config.enabled!==true||config.environment!=='acceptance'||typeof config.origin!=='string'||!pages.has(page))return null;
  try{const u=new URL(config.origin);if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||(u.hostname.replace(/\.$/,'')==='github.io'||u.hostname.replace(/\.$/,'').endsWith('.github.io')))return null;return new URL('/'+page,u.origin).href}catch{return null}
 }
 function mount(doc,config){const href=target(config);if(!href)return false;const host=doc.getElementById('hani-central-entry');if(!host)return false;const a=doc.createElement('a');a.href=href;a.textContent='بوابة V6 — بيئة القبول المستقلة';a.rel='noopener noreferrer';host.replaceChildren(a);host.hidden=false;return true}
 // Route selection carries only a fixed page identifier, never session or record identifiers.
 function entry(config,page){if(!pages.has(page))return null;const portal=target(config);if(!portal)return null;const u=new URL(portal);if(page!=='hani-portal.html')u.searchParams.set('module',page);return u.href}
 function modules(config){return [['السجلات والتوقيعات','hani-sequential-ui.html'],['حضور الطلاب','hani-attendance-ui.html'],['حصصي ومتابعة الطلاب','hani-teacher-followup.html'],['متابعة الأبناء','hani-parent-day.html'],['المراسلات','hani-messages.html'],['السجل التراكمي','hani-student-history.html'],['إحصائيات الحضور','hani-student-statistics.html'],['جداول الحصص','hani-timetable.html']].map(([label,page])=>({label,href:entry(config,page)})).filter(x=>x.href)}
 function mountModules(doc,config){const host=doc.getElementById('hani-central-modules');if(!host)return false;const rows=modules(config);if(!rows.length){host.hidden=true;host.replaceChildren();return false}host.replaceChildren(...rows.map(row=>{const a=doc.createElement('a');a.href=row.href;a.textContent=row.label;a.rel='noopener noreferrer';a.style.cssText='display:block;padding:12px;border:1px solid #bdd8cc;border-radius:12px;color:#174c43;background:white;text-decoration:none';return a}));host.hidden=false;return true}
 return Object.freeze({target,mount,entry,modules,mountModules});
});
