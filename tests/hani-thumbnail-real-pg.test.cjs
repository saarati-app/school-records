'use strict';
// Disposable CI PostgreSQL only. Genuine DB and session queries; synthetic PDF and injected raster.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {Pool}=require('pg'),{createHash,randomBytes}=require('node:crypto'),{once}=require('node:events');
const {deflateSync}=require('node:zlib');
const policy=require('../server-development/sequential-policy.cjs');
const {open}=require('../server-development/sequential-store.cjs');
const {serve,sessions}=require('../server-development/sequential-http.cjs');
const {createRenderer}=require('../server-development/pdf-thumbnail.cjs');
const {fixture}=require('./fixtures/pdf-thumbnail-synthetic.cjs');
const {verifyThumbnailHttp}=require('./fixtures/pdf-thumbnail-http-contract.cjs');
const digest=b=>createHash('sha256').update(b).digest('hex');

function crc32(bytes){
 let n=0xffffffff;for(const byte of bytes){n^=byte;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);}return (n^0xffffffff)>>>0;
}
function chunk(tag,data){
 const type=Buffer.from(tag),size=Buffer.alloc(4),crc=Buffer.alloc(4);
 size.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([type,data])));
 return Buffer.concat([size,type,data,crc]);
}
function colorPng(rgb){
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(1);ihdr.writeUInt32BE(1,4);ihdr[8]=8;ihdr[9]=2;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(Buffer.from([0,...rgb]))),chunk('IEND',Buffer.alloc(0))]);
}
test('real isolated PostgreSQL, sessions, archive versions, revocation and digest checks',async()=>{
 assert.equal(process.env.GITHUB_ACTIONS,'true','CI-only guard');
 const uri=new URL(process.env.HANI_THUMBNAIL_TEST_DB);
 assert.equal(uri.protocol,'postgresql:');assert.equal(uri.hostname,'127.0.0.1');assert.equal(uri.port,'5432');
 assert.equal(uri.pathname,'/hani_thumbnail_ci');assert.equal(uri.username,'hani_thumbnail_ci');
 const pool=new Pool({connectionString:uri.href});
 let server;
 try{
  const db=await pool.query('SELECT current_database() AS name, current_user AS actor');
  assert.deepEqual(db.rows[0],{name:'hani_thumbnail_ci',actor:'hani_thumbnail_ci'});
  const roles=[{id:'thumbnail-manager',role:'manager',school:'synthetic-a'},{id:'thumbnail-supervisor',role:'supervisor',school:'synthetic-a'},{id:'thumbnail-teacher',role:'teacher',school:'synthetic-a'},{id:'thumbnail-foreign',role:'manager',school:'synthetic-b'}];
  const tokens=new Map();
  for(const a of roles){
   await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[a.id,a.school,a.role]);
   const token=randomBytes(32).toString('hex');tokens.set(a.id,token);
   await pool.query("INSERT INTO hani_sign_sessions(token_hash,account,expires) VALUES($1,$2,now()+interval '10 minutes')",[digest(token),a.id]);
  }
  const [manager,supervisor,teacher,foreign]=roles;
  const id='thumbnail-synthetic-record',ink={version:1,strokes:[{width:.02,points:[[.1,.2],[.3,.4]]}]};
  function approve(draft){
   let r=policy.sign(manager,draft,draft.version,'manager',ink);
   r=policy.sign(supervisor,r,r.version,'supervisor',ink);
   return policy.approve(manager,r,r.version);
  }
  const a=approve(policy.create(manager,id,'Synthetic revision 1',[{id:'manager',account:manager.id,role:'manager'},{id:'supervisor',account:supervisor.id,role:'supervisor'}]));
  const draft=policy.reopen(manager,a,a.version,'synthetic revision');
  const b=approve(policy.edit(manager,draft,draft.version,'Synthetic revision 2'));
  const pdf1=fixture('version1').bytes,pdf2=fixture('version2').bytes;
  await pool.query('INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,$3,$4::jsonb)',[id,manager.school,b.version,JSON.stringify(b)]);
  for(const [r,pdf] of [[a,pdf1],[b,pdf2]])await pool.query('INSERT INTO hani_sign_pdf_archive(record,version,approval_digest,byte_digest,pdf) VALUES($1,$2,$3,$4,$5)',[id,r.version,r.approval.digest,digest(pdf),pdf]);
  const store=open(pool),auth=sessions(pool);
  const red=colorPng([255,0,0]),green=colorPng([0,165,0]);
  let rendered=0;const render=createRenderer(async pdf=>{rendered++;if(pdf.equals(pdf1))return red;if(pdf.equals(pdf2))return green;throw Error('unexpected PDF bytes');});
  server=serve(store,auth,null,{thumbnailRenderer:render});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const request=({path,actor})=>fetch('http://127.0.0.1:'+server.address().port+path,{headers:actor?{Authorization:'Bearer '+tokens.get(actor)}:{}});
  const path='/api/signing/records/'+id+'/thumbnail?version='+a.version;
  await store.grant(manager,id,supervisor.id,true);
  assert.equal((await request({path,actor:supervisor.id})).status,200);
  await store.grant(manager,id,supervisor.id,false);
  const result=await verifyThumbnailHttp({request,record:id,allowedActor:manager.id,deniedActors:[null,supervisor.id,teacher.id,foreign.id],versions:[a.version,b.version],missingVersion:999,limits:{maxBytes:512*1024,maxWidth:384,maxHeight:384}});
  assert.equal(result.verifiedImages,2);
  const calls=rendered;
  await pool.query('UPDATE hani_sign_pdf_archive SET byte_digest=$1 WHERE record=$2 AND version=$3',['invalid-synthetic-digest',id,a.version]);
  assert.equal((await request({path,actor:manager.id})).status,409);
  assert.equal(rendered,calls,'tampered archive never reaches renderer');
  await pool.query('UPDATE hani_sign_pdf_archive SET byte_digest=$1 WHERE record=$2 AND version=$3',[digest(pdf1),id,a.version]);
  await pool.query("UPDATE hani_sign_sessions SET expires=now()-interval '1 minute' WHERE account=$1",[manager.id]);
  assert.equal((await request({path,actor:manager.id})).status,401);
  console.log('REAL_PG_SESSION_VERSION_GRANT_DIGEST_PASS');
 }finally{if(server)await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));await pool.end();}
});
