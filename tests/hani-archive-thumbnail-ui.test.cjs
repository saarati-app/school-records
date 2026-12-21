'use strict';
// Executable synthetic runtime tests for Jojo's archive thumbnail UI.
// Runs the exact shipped hani-archive.js in a Node VM with a fake DOM,
// fetch and IntersectionObserver. No network, no real data.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const js = fs.readFileSync(path.join(root, 'hani-archive.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'hani-archive.html'), 'utf8');
const tick = () => new Promise(r => setTimeout(r, 5));
const wait = ms => new Promise(r => setTimeout(r, ms));

class El {
  constructor(tag) {
    this.tagName = tag; this.children = []; this.dataset = {};
    this._text = ''; this.hidden = false; this.value = ''; this.isConnected = true;
  }
  set textContent(v) { this._text = String(v); this.children = []; }
  get textContent() { return this._text + this.children.map(c => c.textContent || '').join(''); }
  append(...nodes) { for (const n of nodes) { if (typeof n === 'object') { n.parent = this; this.children.push(n); } } }
  replaceChildren() { this.children = []; }
  querySelector(sel) {
    const tag = sel.toLowerCase();
    const find = el => { for (const c of el.children) { if (c.tagName === tag) return c; const f = find(c); if (f) return f; } return null; };
    return find(this);
  }
  removeAttribute(name) { delete this[name]; }
}

function harness({ rows, thumbResponder, withObserver = true }) {
  const ids = {};
  for (const id of ['status', 'rows', 'year', 'kind', 'reference', 'controls', 'refresh']) ids[id] = new El('div');
  ids.controls.hidden = true;
  const calls = [];
  const revoked = [], created = [];
  const observers = [];
  const fetchMock = async (url, opts) => {
    calls.push(url);
    if (url.endsWith('/me')) return { ok: true, status: 200, json: async () => ({ id: 1, role: 'manager', school: 1 }) };
    if (url.endsWith('/archive')) return { ok: true, status: 200, json: async () => rows };
    return thumbResponder(url, opts, calls.filter(u => u.includes('/thumbnail')).length);
  };
  const sandbox = {
    console, setTimeout, queueMicrotask, Intl, Date, URL: {
      createObjectURL: () => { const url='blob:synthetic-'+Math.random();created.push(url);return url; },
      revokeObjectURL: u => revoked.push(u),
    },
    AbortController, File: class {}, navigator: {},
    fetch: fetchMock,
    document: {
      getElementById: id => ids[id],
      createElement: tag => new El(tag),
      createTextNode: t => ({ textContent: t }),
      addEventListener: () => {}, visibilityState: 'visible',
    },
    window: { addEventListener: () => {} },
  };
  sandbox.window.HaniVisualStatus = null;
  if (withObserver) {
    sandbox.IntersectionObserver = class {
      constructor(cb) { this.cb = cb; this.disconnected = false; observers.push(this); }
      observe() { queueMicrotask(() => { if (!this.disconnected) this.cb([{ isIntersecting: true }]); }); }
      disconnect() { this.disconnected = true; }
    };
    sandbox.window.IntersectionObserver = sandbox.IntersectionObserver;
  }
  vm.createContext(sandbox);
  vm.runInContext(js, sandbox);
  return { ids, calls, revoked, observers, created };
}

const row = (record, version) => ({
  record, version, category: 'document', bytes: 100,
  filename: record + '.pdf', created_at: '2026-12-01T00:00:00Z',
});
const png = () => ({ ok: true, status: 200, blob: async () => ({ type: 'image/png', size: 100 }) });

let passed = 0;
async function check(name, fn) { await fn(); passed++; console.log('ok -', name); }

(async () => {
  await check('1 fallback without IntersectionObserver still requests thumbnails', async () => {
    const h = harness({ rows: [row('a', 1), row('b', 2)], thumbResponder: png, withObserver: false });
    await wait(30);
    assert.equal(h.calls.filter(u => u.includes('/thumbnail')).length, 2);
  });

  await check('2 SVG rejected, PNG accepted, decode error cleans object URL', async () => {
    const h = harness({
      rows: [row('svg', 1), row('png', 1)],
      thumbResponder: url => url.includes('/svg/')
        ? { ok: true, status: 200, blob: async () => ({ type: 'image/svg+xml', size: 10 }) }
        : png(),
    });
    await wait(30);
    const articles = h.ids.rows.children;
    const svgImg = articles[0].querySelector('img');
    const pngImg = articles[1].querySelector('img');
    assert.equal(svgImg.hidden, true);
    assert.equal(pngImg.hidden, false);
    pngImg.onerror();
    assert.equal(pngImg.hidden, true);
    assert.equal(h.revoked.length, 1);
  });

  await check('3 later 401 clears displayed images and revokes URLs', async () => {
    let n = 0;
    const h = harness({
      rows: [row('a', 1), row('b', 1), row('c', 1)],
      thumbResponder: () => (++n <= 2 ? png() : { ok: false, status: 401, blob: async () => ({}) }),
    });
    await wait(40);
    assert.equal(h.ids.rows.children.length, 0);
    assert.ok(h.revoked.length >= 2);
  });

  await check('4 filter redraw disconnects stale observers', async () => {
    const h = harness({ rows: [row('a', 1)], thumbResponder: png });
    await wait(20);
    const before = h.observers.length;
    h.ids.year.onchange();
    await wait(20);
    assert.ok(h.observers.slice(0, before).every(o => o.disconnected));
  });

  await check('5 concurrency capped at 2 and 503 retried with backoff', async () => {
    let inflight = 0, peak = 0, attempts = 0;
    const h = harness({
      rows: [row('a', 1), row('b', 1), row('c', 1), row('d', 1)],
      thumbResponder: async url => {
        inflight++; peak = Math.max(peak, inflight);
        await wait(15); inflight--;
        if (url.includes('/a/') && ++attempts === 1) return { ok: false, status: 503, blob: async () => ({}) };
        return png();
      },
    });
    await wait(900);
    assert.ok(peak <= 2, 'peak=' + peak);
    assert.ok(h.calls.filter(u => u.includes('/a/thumbnail')).length >= 2);
  });

  await check('6 noncanonical or unsafe versions never requested', async () => {
    const h = harness({
      rows: [row('a', '01'), row('b', 1.5), row('c', '9007199254740993'), row('d', '2')],
      thumbResponder: png,
    });
    await wait(30);
    const thumbs = h.calls.filter(u => u.includes('/thumbnail'));
    assert.equal(thumbs.length, 1);
    assert.match(thumbs[0], /\/d\/thumbnail\?version=2$/);
  });

  await check('7 late response after redraw does not create stale object URL', async () => {
    let releaseOld, count=0;
    const h=harness({rows:[row('a',1)],thumbResponder:()=>++count===1?new Promise(resolve=>{releaseOld=resolve}):png()});
    await wait(30);
    assert.equal(typeof releaseOld,'function');
    h.ids.year.onchange();
    await wait(30);
    assert.equal(h.created.length,1);
    releaseOld(png());
    await wait(30);
    assert.equal(h.created.length,1,'late aborted response must not create an object URL');
    h.ids.year.onchange();
    await wait(30);
    assert.equal(h.created.length,2);
    assert.equal(h.created.filter(url=>!h.revoked.includes(url)).length,1);
  });

  await check('8 response over backend byte budget fails safely', async () => {
    const h=harness({rows:[row('a',1)],thumbResponder:()=>({ok:true,status:200,blob:async()=>({type:'image/png',size:524289})})});
    await wait(30);
    assert.equal(h.created.length,0);
    assert.equal(h.ids.rows.children[0].querySelector('img').hidden,true);
  });

  await check('static contract preserved', async () => {
    assert.match(js, /cache:'no-store'/);
    assert.doesNotMatch(js, /localStorage|sessionStorage|indexedDB/);
    assert.match(html, /\.thumb img/);
  });

  console.log(`\n${passed} executable synthetic UI checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
