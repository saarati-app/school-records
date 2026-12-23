'use strict';
// No login, database, account, credentials or record data is available in this process.
const https=require('node:https'),fs=require('node:fs');
const html='<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="refresh" content="8"><title>منظومتي المدرسية — تحديث مؤقت</title><style>body{font:18px/1.7 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f2f9f6;color:#164a39}main{max-width:36rem;padding:1.5rem;text-align:center}a{color:inherit}</style><main><h1>جارٍ تحديث منظومتي المدرسية</h1><p>الخادم يتحقق من سلامة البيانات قبل استئناف العمل. ستجدد هذه الصفحة تلقائيًا عند عودة الخدمة.</p><p>إذا كنت تعدّل مستندًا في نافذة أخرى، اتركها مفتوحة حتى يعود الاتصال.</p><p>هذه الصفحة لا تستقبل البيانات أو تحفظ أي إجراءات.</p></main></html>';
function maintenance(options){return https.createServer(options,(req,res)=>{
 const get=req.method==='GET'||req.method==='HEAD';
 const wantsHtml=req.headers['sec-fetch-mode']==='navigate'||String(req.headers.accept||'').includes('text/html');
 const navigation=get&&wantsHtml&&(!req.url.startsWith('/api/signing/')||/^\/api\/signing\/v5(?:-original)?\/index\.html(?:[?#]|$)/.test(req.url));
 res.writeHead(503,{'Cache-Control':'no-store, max-age=0','Retry-After':'8','X-Hani-Maintenance':'1','Content-Type':navigation?'text/html; charset=utf-8':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",'Connection':'close'});
 res.end(req.method==='HEAD'?undefined:navigation?html:JSON.stringify({error:'تحديث مؤقت للخادم؛ لم يستلم الإجراء. أعد المحاولة بعد عودة الاتصال.',maintenance:true}));
});}
if(require.main===module){const port=Number(process.env.PORT||8443);if(port!==8443)throw Error('Maintenance port must equal the staged upstream');maintenance({key:fs.readFileSync('/app/.hani-tls/key.pem'),cert:fs.readFileSync('/app/.hani-tls/cert.pem')}).listen(port,'0.0.0.0');}
module.exports={maintenance};
