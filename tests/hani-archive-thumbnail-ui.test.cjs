'use strict';
// Synthetic UI contract tests for Jojo's archive thumbnail preview.
// No network, no real data: asserts the shipped UI source honors the
// approved contract until Dot's verified backend handoff.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const js = fs.readFileSync(path.join(root, 'hani-archive.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'hani-archive.html'), 'utf8');

let passed = 0;
function check(name, fn) { fn(); passed++; console.log('ok -', name); }

check('thumbnail uses explicit positive version only', () => {
  assert.match(js, /\/thumbnail\?version='/);
  assert.match(js, /Number\.isInteger\(v\)\|\|v<1/);
  assert.doesNotMatch(js, /thumbnail\?version=latest/);
});

check('thumbnail fetch is authenticated and never cached', () => {
  assert.match(js, /fetch\(url,\{credentials:'same-origin',cache:'no-store'/);
  assert.doesNotMatch(js, /localStorage|sessionStorage|indexedDB/);
});

check('lazy loading with bounded concurrency', () => {
  assert.match(js, /IntersectionObserver/);
  assert.match(js, /activeThumbs<3/);
  assert.match(js, /img\.loading='lazy'/);
});

check('stale requests aborted and object URLs revoked', () => {
  assert.match(js, /AbortController/);
  assert.match(js, /URL\.revokeObjectURL/);
  assert.match(js, /function clear\(\)\{releaseThumbs\(\)/);
  assert.match(js, /function render\(\)\{releaseThumbs\(\)/);
});

check('saved document is distinguished from template, safe fallback', () => {
  assert.match(js, /مستند محفوظ/);
  assert.match(js, /تعذر تحميل المصغر/);
  assert.doesNotMatch(js, /catalog4990|قالب/);
});

check('only image blobs are shown as thumbnails', () => {
  assert.match(js, /blob\.type\.startsWith\('image\/'\)/);
});

check('existing download, share and filters preserved', () => {
  assert.match(js, /تنزيل PDF/);
  assert.match(js, /navigator\.share/);
  assert.match(js, /\$\('year'\)\.onchange=render/);
  assert.match(js, /\$\('reference'\)\.oninput=render/);
});

check('thumbnail figure styling present in archive page', () => {
  assert.match(html, /\.thumb img/);
  assert.match(html, /hani-archive\.js/);
});

console.log(`\n${passed} synthetic UI checks passed`);
