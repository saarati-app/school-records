'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createHash } = require('node:crypto');
const policy = require('../server-development/sequential-policy.cjs');
const { open } = require('../server-development/sequential-store.cjs');
const { serve } = require('../server-development/sequential-http.cjs');
const { createRenderer, MAX_PDF_BYTES } = require('../server-development/pdf-thumbnail.cjs');

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const manager = { id: 'm', school: 'synthetic', role: 'manager' };
const supervisor = { id: 's', school: 'synthetic', role: 'supervisor' };
const teacher = { id: 't', school: 'synthetic', role: 'teacher' };
const foreign = { id: 'f', school: 'elsewhere', role: 'manager' };
const ink = { version: 1, strokes: [{ width: .02, points: [[.1, .2]] }] };
const first = Buffer.from('%PDF-1.4\nmocked archive v1');
const newest = Buffer.from('%PDF-1.4\nmocked archive v2');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aNTkAAAAASUVORK5CYII=', 'base64');
const endpoint = '/api/signing/records/demo/thumbnail';
const authError = () => Object.assign(Error('Unauthorized'), {status: 401});

function fixture() {
  const approve = draft => {
    let r = policy.sign(manager, draft, draft.version, 'm', ink);
    r = policy.sign(supervisor, r, r.version, 's', ink);
    r = policy.sign(teacher, r, r.version, 't', ink);
    return policy.approve(manager, r, r.version);
  };
  const a = approve(policy.create(manager, 'demo', 'First', [
    {id:'m',account:'m',role:'manager'}, {id:'s',account:'s',role:'supervisor'}, {id:'t',account:'t',role:'teacher'},
  ]));
  const draft = policy.reopen(manager, a, a.version, 'Synthetic revision');
  const b = approve(policy.edit(manager, draft, draft.version, 'Second'));
  const approved = (record, pdf) => ({ approval_digest: record.approval.digest, byte_digest: digest(pdf), pdf });
  const fx = { state: {...b, readGrants:[{account:'s'}]}, a, b, archive:new Map([[a.version,approved(a,first)],[b.version,approved(b,newest)]]), reads:[], revoked:false };
  const lookup = (sql, args) => {
    let rows;
    if (['BEGIN','COMMIT','ROLLBACK'].includes(sql)) rows = [];
    else if (sql.startsWith('SELECT id,school,role FROM hani_sign_accounts')) {
      rows = [manager, supervisor, teacher, foreign].filter(x => x.id === args[0]);
    } else if (sql.startsWith('SELECT state FROM hani_sign_records')) {
      rows = args[0] === fx.state.id && args[1] === fx.state.school ? [{state:fx.state}] : [];
    } else if (sql.includes('FROM hani_sign_pdf_archive') && sql.includes('CASE WHEN')) {
      fx.reads.push(args[1]);
      assert.equal(args[2], MAX_PDF_BYTES);
      const hit = fx.archive.get(args[1]);
      rows = hit ? [{ ...hit, pdf:hit.pdf.length <= args[2] ? hit.pdf : null }] : [];
    } else if (sql.startsWith('SELECT approval_digest,byte_digest,pdf FROM hani_sign_pdf_archive')) {
      const hit = fx.archive.get(args[1]);
      rows = hit ? [hit] : [];
    } else throw Error('Unexpected query: '+sql);
    return {rows,rowCount:rows.length};
  };
  const byToken = { a:manager,b:supervisor,c:teacher,d:foreign };
  const auth = { async verify(token) {
    if (!token || fx.revoked || !byToken[token[0]]) throw authError();
    return byToken[token[0]];
  }};
  fx.store = open({async connect(){return {query:lookup,release(){}};}});
  fx.auth = auth;
  return fx;
}

async function client(t, fx, run) {
  const server = serve(fx.store,fx.auth,null,{thumbnailRenderer:createRenderer(run)});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve())));
  return (path, token='a', method='GET') => fetch('http://127.0.0.1:'+server.address().port+path,
    {method,headers:token?{Authorization:'Bearer '+token.repeat(64)}:{}});
}

test('endpoint requires explicit canonical unique positive version and an authenticated session', async t => {
  const fx=fixture(), get=await client(t,fx,()=>{throw Error('unexpected render');});
  for (const query of ['', '?version=0','?version=1e0','?version=01','?version=1.0','?version=%2B1','?version=9007199254740992','?version=4&version=5']) {
    assert.equal((await get(endpoint+query)).status,400,query);
  }
  assert.equal((await get(endpoint+'?version='+fx.a.version,null)).status,401);
  assert.equal((await get(endpoint+'?version='+fx.a.version,'a','POST')).status,404);
  assert.deepEqual(fx.reads,[]);
});

test('exact archived revisions render independently; existing PDF still downloads', async t => {
  const fx=fixture(), renders=[];
  const get=await client(t,fx,async pdf=>{renders.push(pdf);return png;});
  for (const rev of [fx.a.version,fx.b.version,fx.a.version]) {
    const res=await get(endpoint+'?version='+rev);
    assert.equal(res.status,200);
    assert.equal(res.headers.get('content-type'),'image/png');
    assert.equal(res.headers.get('cache-control'),'private, no-store');
    assert.equal(res.headers.get('cross-origin-resource-policy'),'same-origin');
    assert.equal(res.headers.get('etag'),null);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()),png);
  }
  assert.deepEqual(renders,[first,newest,first]); // no persistent/memoized image
  assert.equal((await get(endpoint+'?version=2')).status,404);
  const old=await get('/api/signing/records/demo/pdf?version='+fx.a.version);
  assert.equal(old.headers.get('content-type'),'application/pdf');
  assert.deepEqual(Buffer.from(await old.arrayBuffer()),first);
});

test('manager scope, explicit supervisor grant even for signers, and denied roles', async t => {
  const fx=fixture(), get=await client(t,fx,async()=>png);
  const path=endpoint+'?version='+fx.a.version;
  assert.equal((await get(path,'b')).status,200);
  fx.state.readGrants=[];
  assert.equal((await get(path,'b')).status,404);
  assert.equal((await get(path,'c')).status,403);
  assert.equal((await get(path,'d')).status,404);
  assert.deepEqual(fx.reads,[fx.a.version]);
});

test('absent row, corrupt bytes, approval mismatch, and input limit do not reach renderer', async t => {
  const fx=fixture(), row=fx.archive.get(fx.a.version), path=endpoint+'?version='+fx.a.version;
  let called=0;
  const get=await client(t,fx,async()=>{called++;return png;});
  fx.archive.set(fx.a.version,{...row,pdf:newest});
  assert.equal((await get(path)).status,409);
  fx.archive.set(fx.a.version,{...row,approval_digest:'wrong'});
  assert.equal((await get(path)).status,409);
  fx.archive.set(fx.a.version,{...row,pdf:Buffer.alloc(MAX_PDF_BYTES+1)});
  assert.equal((await get(path)).status,413);
  fx.archive.delete(fx.a.version);
  assert.equal((await get(path)).status,404);
  assert.equal(called,0);
});

test('deny delivery if a grant or session disappears while rendering', async t => {
  const fx=fixture(), get=await client(t,fx,async()=>{fx.state.readGrants=[];return png;});
  const path=endpoint+'?version='+fx.a.version;
  assert.equal((await get(path,'b')).status,404);
  const fx2=fixture(), get2=await client(t,fx2,async()=>{fx2.revoked=true;return png;});
  assert.equal((await get2(path)).status,401);
});

test('limit concurrent work before loading bytes and release slots after failure', async () => {
  const waiting=[];
  const render=createRenderer(()=>new Promise((resolve,reject)=>waiting.push({resolve,reject})));
  const a=render(async()=>first), b=render(async()=>first);
  await assert.rejects(render(()=>{throw Error('should not load');}),{status:503});
  waiting[0].reject(Error('render failed'));
  waiting[1].resolve(png);
  await assert.rejects(a,/render failed/);
  assert.equal(await b,png);
  const result=render(async()=>first);
  await Promise.resolve();
  waiting[2].resolve(png);
  assert.equal(await result,png);
});

test('reject non-PDF input and invalid or excessive raster output', async () => {
  await assert.rejects(createRenderer(async()=>png)(async()=>Buffer.from('no')),{status:422});
  await assert.rejects(createRenderer(async()=>Buffer.from('<svg>'))(async()=>first),{status:422});
  const huge=Buffer.from(png);
  huge.writeUInt32BE(385,16);
  await assert.rejects(createRenderer(async()=>huge)(async()=>first),{status:422});
  await assert.rejects(createRenderer(async()=>Buffer.alloc(512*1024+1))(async()=>first),{status:422});
});
