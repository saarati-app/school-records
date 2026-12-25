'use strict';
// Enabled only for the explicitly approved zero-state clean release. The old UI
// cannot serve a document even to an authenticated browser; API authorization
// is still handled by the existing server boundary.
const roles=new Set(['manager','teacher','parent','supervisor']);
const safeId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v);
const retiredWorkers=new Set(['/sw.js','/hani-push-worker.js','/api/signing/v5/sw.js','/api/signing/v5-original/sw.js']);
const RETIRE=`'use strict';
self.addEventListener('install', e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate', e=>e.waitUntil((async()=>{
  for(const name of await caches.keys()) if(/^hani-offline-public-shell-v\\d+$/.test(name)||/^school-web-(?:[0-9.]+|hani-v6-library-\\d+)$/.test(name)) await caches.delete(name);
  await self.clients.claim();
  await self.registration.unregister();
  for(const client of await self.clients.matchAll({type:'window',includeUncontrolled:false})){
    const u=new URL(client.url),role=['manager','teacher','parent','supervisor'].includes(u.searchParams.get('role'))?u.searchParams.get('role'):'manager';
    if(u.pathname.startsWith('/clean-v5/')||u.pathname==='/manzoomati.html') continue;
    if(u.origin===self.location.origin) await client.navigate('/clean-v5/index.html?role='+role).catch(()=>{});
  }
})()));
`;
function cleanUrl(role,view,params={}){
 const q=new URLSearchParams({role:roles.has(role)?role:'manager'});
 if(view)q.set('view',view);
 for(const [k,v] of Object.entries(params))if(safeId(v))q.set(k,v);
 return '/clean-v5/index.html?'+q.toString();
}
function handle(req,res,url,assets){
 const p=url.pathname,method=req.method,read=method==='GET'||method==='HEAD';
 const out=(code,type,body,headers={})=>{res.statusCode=code;res.setHeader('Content-Type',type);res.setHeader('Cache-Control','no-store');for(const [k,v] of Object.entries(headers))res.setHeader(k,v);res.end(method==='HEAD'?undefined:body);return true;};
 const redirect=location=>out(303,'text/plain; charset=utf-8','انتقل إلى منظومتي المدرسية الجديدة.',{Location:location});
 const gone=()=>out(410,'application/json; charset=utf-8',JSON.stringify({error:'هذه الصفحة القديمة أوقفت. افتح منظومتي المدرسية الجديدة.',entry:'/manzoomati.html'}));
 if(read&&retiredWorkers.has(p))return out(200,'text/javascript; charset=utf-8',RETIRE,{'Service-Worker-Allowed':p.startsWith('/api/signing/v5')?p.slice(0,p.lastIndexOf('/')+1):'/'});
 // Reject outdated cached clients before all state-changing signing APIs; the
 // marker is version compat only, never a substitute for auth or CSRF.
 if(!read&&p.startsWith('/api/signing/')&&req.headers['x-hani-clean-client']!=='1')
  return out(409,'application/json; charset=utf-8',JSON.stringify({error:'يلزم فتح الإصدار الجديد من منظومتي المدرسية.',entry:'/manzoomati.html'}));
 if(!read)return false;
 const inputRole=url.searchParams.get('role')||url.searchParams.get('sessionRole');
 const role=roles.has(inputRole)?inputRole:null;
 if(p==='/'||p==='/index.html')return redirect('/manzoomati.html');
 if(p==='/hani-portal.html')return redirect(role?cleanUrl(role):'/manzoomati.html');
 if(p==='/teacher.html')return redirect(cleanUrl('teacher'));
 if(p==='/supervisor.html')return redirect(cleanUrl('supervisor'));
 if(p==='/api/signing/v5-original/index.html'||p==='/api/signing/v5/index.html'||p==='/api/signing/owner-project.html'){
   const staff=url.searchParams.get('staffSettings');
   return redirect(cleanUrl('manager',safeId(staff)?'staff-profile':null,safeId(staff)?{id:staff}:{}));
 }
 if(p==='/hani-sequential-ui.html'||p==='/hani-record-revision.html'){
   const id=url.searchParams.get('record');
   if(!safeId(id)||!role)return gone();
   return redirect(cleanUrl(role,p.endsWith('record-revision.html')?'record-edit':'task',{id}));
 }
 if(p==='/hani-account-recovery.html')return redirect(cleanUrl(role||'manager')+'&recovery=true');
 const oldManifest=/^\/hani-push-manifest(?:-(manager|teacher|parent|supervisor))?\.webmanifest$/.exec(p);
 if(oldManifest)return redirect('/clean-v5/manifest-'+(oldManifest[1]||role||'manager')+'.webmanifest');
 // Known old entry paths are translated to their single clean view, not to
 // another legacy document. Unrecognized and all old static resources are gone.
 const direct={
  '/hani-staff-ledger.html':['manager','absence'],
  '/hani-notification-inbox.html':[null,'notifications'],
  '/hani-timetable.html':[null,'timetable'],
  '/hani-v5-timetable.html':['manager','timetable'],
  '/hani-account-admin.html':['manager','settings'],
  '/hani-archive.html':[null,'documents-archive'],
  '/hani-attendance-ui.html':[null,'student-attendance'],
  '/hani-teacher-followup.html':['teacher','class-followup'],
  '/hani-parent-day.html':['parent','parent-records']
 };
 if(direct[p]){const [fixed,view]=direct[p];return redirect(cleanUrl(fixed||role||'manager',view));}
 if(p==='/manzoomati.html'){
  const asset=assets?.['/clean-v5/landing.html'];
  if(!asset?.body)return out(503,'application/json; charset=utf-8',JSON.stringify({error:'واجهة الإصدار الجديد غير جاهزة'}));
  return out(200,'text/html; charset=utf-8',asset.body,{'X-Robots-Tag':'index, follow','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"});
 }
 if(p==='/robots.txt'||p.startsWith('/clean-v5/')||p.startsWith('/hani-guides/')||p==='/hani-push-icon.png'||p==='/hani-push-icon-192.png'||p.startsWith('/hani-pdf-engine/'))return false;
 // The old scope served every static page under these prefixes. Never return
 // old HTML, even when old sessions/caches exist. Dynamic API paths remain.
 if(p.startsWith('/api/signing/v5-original/')||p.startsWith('/api/signing/v5/'))return gone();
 if(assets&&Object.hasOwn(assets,p))return gone();
 if(p.endsWith('.html')||p.endsWith('.js')||p.endsWith('.webmanifest'))return gone();
 return false;
}
module.exports={handle,cleanUrl,RETIRE};
