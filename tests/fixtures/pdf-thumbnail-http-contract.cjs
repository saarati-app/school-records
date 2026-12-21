'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');

// Request adapter MUST target a disposable synthetic server, never a live school.
// Adapter: async ({path, actor}) => Fetch Response.
// The caller supplies existing authorized/unauthorized synthetic actors.
// No network client, credentials, database, or renderer are embedded here.
const PNG = Buffer.from([137,80,78,71,13,10,26,10]);

function rasterSize(bytes, mime) {
  if (mime === 'image/png') {
    assert.ok(bytes.length >= 33 && bytes.subarray(0,8).equals(PNG), 'PNG signature');
    assert.equal(bytes.readUInt32BE(8),13,'PNG IHDR length');
    assert.equal(bytes.toString('ascii',12,16),'IHDR');
    return [bytes.readUInt32BE(16),bytes.readUInt32BE(20)];
  }
  assert.equal(mime,'image/jpeg','only approved raster MIME types');
  assert.ok(bytes.length > 4 && bytes.readUInt16BE(0) === 0xffd8,'JPEG SOI');
  let at=2;
  while (at+4 <= bytes.length) {
    assert.equal(bytes[at++],0xff,'JPEG marker');
    while (bytes[at] === 0xff) at++;
    const marker=bytes[at++];
    if (marker === 0xda || marker === 0xd9) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    assert.ok(at+2 <= bytes.length,'JPEG segment length');
    const n=bytes.readUInt16BE(at);
    assert.ok(n>=2 && at+n<=bytes.length,'bounded JPEG segment');
    if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)) {
      assert.ok(n>=8,'JPEG frame size');
      return [bytes.readUInt16BE(at+5),bytes.readUInt16BE(at+3)];
    }
    at+=n;
  }
  assert.fail('JPEG frame not found');
}

function privacy(headers) {
  const controls=(headers.get('cache-control')||'').toLowerCase().split(',').map(s=>s.trim());
  assert.ok(controls.includes('private'),'private cache policy');
  assert.ok(controls.includes('no-store'),'no-store cache policy');
  assert.equal(headers.get('etag'),null,'no public ETag');
  assert.equal(headers.get('x-content-type-options')?.toLowerCase(),'nosniff');
}

async function image(response, limits) {
  assert.equal(response.status,200,'authorized thumbnail response');
  privacy(response.headers);
  const mime=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  const bytes=Buffer.from(await response.arrayBuffer());
  assert.ok(bytes.length>0 && bytes.length<=limits.maxBytes,'image byte budget');
  const [w,h]=rasterSize(bytes,mime);
  assert.ok(w>0 && h>0 && w<=limits.maxWidth && h<=limits.maxHeight,'image dimension budget');
  return {digest:createHash('sha256').update(bytes).digest('hex'),width:w,height:h,mime};
}

async function denied(response, statuses) {
  assert.ok(statuses.includes(response.status),'denied, invalid or absent thumbnail');
  assert.doesNotMatch(response.headers.get('content-type')||'',/^(image\/|application\/pdf)/i);
  assert.match(response.headers.get('cache-control')||'',/\bno-store\b/i);
  assert.equal(response.headers.get('etag'),null);
  const bytes=Buffer.from(await response.arrayBuffer());
  assert.ok(!bytes.subarray(0,8).equals(PNG) && !bytes.subarray(0,5).equals(Buffer.from('%PDF-')),'no image or PDF bytes on denial');
}

// Limits must be taken from the reviewed implementation contract, not invented here.
// cases must include at least one denied actor (grant/role/school/session) and missing
// version. Caller should include every applicable role and a revoked-grant case.
async function verifyThumbnailHttp({request,record,allowedActor,deniedActors,missingVersion,versions,limits}) {
  assert.match(record,/^[A-Za-z0-9_-]{1,128}$/);
  assert.ok(Array.isArray(versions)&&versions.length===2&&versions.every(v=>Number.isSafeInteger(v)&&v>0)&&versions[0]!==versions[1]);
  assert.ok(Number.isSafeInteger(missingVersion)&&missingVersion>0&&!versions.includes(missingVersion));
  assert.ok(Array.isArray(deniedActors)&&deniedActors.length>0);
  for (const k of ['maxBytes','maxWidth','maxHeight']) assert.ok(Number.isSafeInteger(limits[k])&&limits[k]>0);
  const path='/api/signing/records/'+record+'/thumbnail';
  const get=(suffix,actor)=>request({path:path+suffix,actor});
  const a=await image(await get('?version='+versions[0],allowedActor),limits);
  const b=await image(await get('?version='+versions[1],allowedActor),limits);
  assert.notEqual(a.digest,b.digest,'distinct synthetic first pages must not resolve to latest or the same image');
  for (const suffix of ['', '?version=', '?version=0', '?version=-1', '?version=1.5', '?version=abc', '?version=9007199254740992', '?version='+versions[0]+'&version='+versions[1]]) {
    await denied(await get(suffix,allowedActor),[400,404]);
  }
  await denied(await get('?version='+missingVersion,allowedActor),[404]);
  for (const actor of deniedActors) {
    await denied(await get('?version='+versions[0],actor),[401,403,404]);
  }
  return {verifiedImages:2,invalidVersionCases:8,missingVersionCases:1,deniedActors:deniedActors.length,first:a,second:b};
}

module.exports={verifyThumbnailHttp,rasterSize};
