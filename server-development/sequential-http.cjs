'use strict';
// Development HTTP boundary. No production deployment or external authentication calls.
const http=require('node:http'),{createHash,randomBytes}=require('node:crypto');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const digest=t=>createHash('sha256').update(t).digest('hex');
function sessions(pool){
 return {
 async issue(account,ttl=3600000){if(!Number.isSafeInteger(ttl)||ttl<=0||ttl>86400000)fail(400,'Invalid expiry');const token=randomBytes(32).toString('hex');const r=await pool.query('INSERT INTO hani_sign_sessions(token_hash,account,expires) SELECT $1,id,now()+($2::bigint * interval \'1 millisecond\') FROM hani_sign_accounts WHERE id=$3 AND active=true',[digest(token),ttl,account]);if(r.rowCount!==1)fail(401,'Unauthorized');return token;},
 async verify(token){if(typeof token!=='string'||!/^[0-9a-f]{64}$/.test(token))fail(401,'Unauthorized');const q=await pool.query('SELECT a.id FROM hani_sign_sessions s JOIN hani_sign_accounts a ON a.id=s.account WHERE s.token_hash=$1 AND s.expires>now() AND a.active=true',[digest(token)]);if(q.rowCount!==1)fail(401,'Unauthorized');return q.rows[0];},
 async revoke(token){await pool.query('DELETE FROM hani_sign_sessions WHERE token_hash=$1',[digest(token)]);}
 };
}
async function body(req){let size=0,parts=[];for await(const c of req){size+=c.length;if(size>1048576)fail(413,'Request too large');parts.push(c);}let b;try{b=JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{fail(400,'Invalid JSON');}if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'Invalid request');return b;}
function serve(store,auth){return http.createServer(async(req,res)=>{res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');try{const token=(req.headers.authorization||'').match(/^Bearer ([0-9a-f]{64})$/)?.[1];const a=await auth.verify(token);const p=new URL(req.url,'http://localhost').pathname;const m=p.match(/^\/api\/signing\/records\/([a-zA-Z0-9_-]{1,128})(?:\/(sign|approve|reopen|edit))?$/);let out;if(req.method==='POST'&&p==='/api/signing/logout'){await auth.revoke(token);out={ok:true};}else if(req.method==='POST'&&p==='/api/signing/records'){const b=await body(req);if(typeof b.id!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(b.id))fail(400,'Invalid id');out=await store.create(a,b.id,b.body,b.slots);res.statusCode=201;}else if(m&&!m[2]&&req.method==='GET'){out=await store.read(a,m[1]);}else if(m&&m[2]&&req.method==='POST'){const b=await body(req);if(!Number.isSafeInteger(b.version)||b.version<1)fail(400,'Invalid version');out=await store.change(a,m[1],b.version,m[2],b);}else fail(404,'Not found');res.end(JSON.stringify(out));}catch(e){res.statusCode=e.status||500;res.end(JSON.stringify({error:e.status?e.message:'Internal error'}));}});}
module.exports={sessions,serve};
