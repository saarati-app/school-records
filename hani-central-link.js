'use strict';
// Safe, explicit navigation from the static V5 shell to an isolated V6 origin.
// No credentials, school data, API requests or production defaults cross origins.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.HaniCentralLink=factory()})(globalThis,function(){
 const pages=new Set(['hani-portal.html','hani-sequential-ui.html','hani-attendance-ui.html','hani-teacher-followup.html','hani-parent-day.html','hani-messages.html','hani-student-history.html','hani-student-statistics.html','hani-timetable.html']);
 function target(config,page='hani-portal.html'){
  if(!config||config.enabled!==true||config.environment!=='acceptance'||typeof config.origin!=='string'||!pages.has(page))return null;
  try{const u=new URL(config.origin);if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||u.hostname.endsWith('.github.io'))return null;return new URL('/'+page,u.origin).href}catch{return null}
 }
 function mount(doc,config){const href=target(config);if(!href)return false;const host=doc.getElementById('hani-central-entry');if(!host)return false;const a=doc.createElement('a');a.href=href;a.textContent='بوابة V6 — بيئة القبول المستقلة';a.rel='noopener noreferrer';host.replaceChildren(a);host.hidden=false;return true}
 return Object.freeze({target,mount});
});
