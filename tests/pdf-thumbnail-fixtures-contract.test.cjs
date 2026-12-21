'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { fixture } = require('./fixtures/pdf-thumbnail-synthetic.cjs');

function verifyXref(bytes) {
  const source = bytes.toString('ascii');
  assert.match(source, /%PDF-1\.4\n/);
  const [, xref] = /startxref\n(\d+)\n%%EOF\n$/.exec(source);
  assert.equal(source.slice(Number(xref), Number(xref) + 5), 'xref\n');
  const lines = source.slice(Number(xref)).split('\n');
  const [,count] = lines[1].split(' ').map(Number);
  for (let n = 1; n < count; n++) {
    const offset = Number(lines[n + 2].slice(0,10));
    assert.equal(source.slice(offset, offset + String(n).length + 6), n + ' 0 obj');
  }
}

for (const name of ['version1','version2','rotated','enormousPage']) {
  test(name + ' fixture has deterministic bytes, valid xref and expected digest', () => {
    const a = fixture(name), b = fixture(name);
    assert.deepEqual(a.bytes,b.bytes);
    verifyXref(a.bytes);
    assert.equal(createHash('sha256').update(a.bytes).digest('hex'), a.expected.sha256);
    assert.match(a.bytes.toString('ascii'), new RegExp('/Count ' + a.expected.pageCount + ' '));
  });
}
test('exact-version fixture must differ at first page and digest', () => {
  const a = fixture('version1'), b = fixture('version2');
  assert.notEqual(a.expected.sha256,b.expected.sha256);
  assert.equal(a.expected.firstPage,'red');
  assert.equal(b.expected.firstPage,'green');
  assert.match(a.bytes.toString('ascii'), /VERSION 1 PAGE 1/);
  assert.match(b.bytes.toString('ascii'), /VERSION 2 PAGE 1/);
  assert.match(a.bytes.toString('ascii'), /VERSION 1 PAGE 2/);
});
test('rotated and enormous-page cases have distinct geometry', () => {
  assert.deepEqual(fixture('rotated').expected.firstPageSize,[160,240]);
  assert.match(fixture('rotated').bytes.toString('ascii'), /\/Rotate 90/);
  assert.match(fixture('enormousPage').bytes.toString('ascii'), /\/MediaBox \[0 0 14400 14400\]/);
});
test('malformed fixture is deliberately incomplete and unknown names fail closed', () => {
  assert.equal(fixture('malformed').expected.valid,false);
  assert.doesNotMatch(fixture('malformed').bytes.toString('ascii'), /%%EOF/);
  assert.throws(() => fixture('constructor'),RangeError);
});
