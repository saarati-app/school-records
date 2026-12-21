'use strict';
// Integrated synthetic regression: actual HTTP/store code and archive JS in VM.
// DB, auth, renderer, DOM, me/archive lifecycle are synthetic; PNGs are generated from fixture page 1.
// No school records, live services or production renderer exercise.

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
const first = require('./fixtures/pdf-thumbnail-synthetic.cjs').fixture('version1').bytes;
const newest = require('./fixtures/pdf-thumbnail-synthetic.cjs').fixture('version2').bytes;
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

let passed = 0;
async function check(name, fn) { await fn(); passed++; console.log('ok -', name); }


test('isolated UI to actual Dot HTTP/store with mocked DB/auth/renderer: exact revisions and session revoke',async t=>{
 const fx=fixture();
 const red=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAPAAAACgCAIAAAC9uXYyAAAACXBIWXMAAA7EAAAOxAGVKw4bAAAIZElEQVR4nO3ZeehlYxzH8WsZ+5atsTb2fRvJoKaGxh6GmkRZwj+SkOx/2EeySwihaPwhRaZGEU2IIcMY1NiF+MNujP3x+c45nXvuvb/7mxm/j76T3qdX07nPee65n9893/M8zz3TKZ0O8L+RnwAwyk8AGOUnAIzyEwBG+QkAo/wEgFF+AsAoPwFglJ8AMMpPABjlJwCM8hMARvkJAKP8BIBRfgLAKD8BYJSfADDKTwAY5ScAjPITAEb5CQCj/ASAUX4CwCg/AWCUnwAwyk8AGOUnAIzyEwBG+QkAo/wEgFF+AsAoPwFglJ8AMMpPABjlJwCM8hMARvkJAKP8BIBRfgLAKD8BYJSfADDKTwAY5ScAjPITAEb5CQCj/ASAUX4CwCg/AWCUnwAwyk8AGOUnAIzyEwBG+QkAo/wEgFF+AsAoPwFglJ8AMMpPABjlJwCM8hMARvkJAKP8BIBRfgLAKD8BYJSfADDKTwAY5ScAjPITAEb5CQCj/ASAUX4CwCg/AWCUnwAwyk8AGOUnAIzyEwBG+QkAo/wEgFF+AsAoPwFglJ8AMMpPABjlJwCM8hMARvkJAKP8BIBRfgLAKD8BYJSfADDKTwAY5ScAjPITAEb5CQCj/ASAUX4CwCg/AWCUnwAwyk8AGOUnAIzyEwBG+QkAo/wEgFF+AsAoPwFglJ8AMMpPABjlJwCM8hMARvkJAKP8BIBRfgLAKD8BYJSfADDKTwAY5ScAjPITAEb5CQCj/ASAUX4CwCg/AWCUnwAwyk8AGOUnAIzyEwBG+QkAo/wEgFF+AsAoPwFgNLb3b7FF2W23/saNNioTJ8bO+PFl3337bbVV3W3vvbuN6r/55v3nWXfdMmVKmTatbLttT7vOsP32PS3jxsXZjj++7LFHWWWVnkN77RUh2y1rrBGfuNJKQ/+ozTYbuX2ttXr+kAkTRjjJ6qvHoa23HuHt6qwwJ5xQDj20bLppz6HRv6hB660XYfKKZkU2tvfr8vz+e9lww57Gu+8ur7wSO5dfXv76q3z/fY8bb6y7/fxzWbSobvzpp6Lt9de7V/HYY8s335Tvvitz5pSvvy7vvNMtgnvuKbNn92RQT51qwYKyeHH58suomOaoTv7ZZ2Xttbstqipt7ZY23RIffDDyof33jzf+8EOcU/9q+/jjMmlST59TT432efP636sPVeOff5b33os8v/1Wbr65e3T0L2rQE0+Uk09OL50V09jev9pqUXNnndVt0Tj01Vfl3HPr6/Tmm0Pfq4JuXxWV8ocflkcfjX1Vm0r8/PPLyivHSw3AjzwS5V71bBf09OlRHOecU/dcddX4UNXNIYfUHVQZ6nDHHd0PGlbQumE0xs+fv5SC1vxTvdx11/LMM/2dn322vPRSdNtpp26jBlSV/mOPlfXXr1sUT8EuuaR+OfoX1f5u99uvXHddnJ+CHmLMp7jvvvL8892XkyfHYKM5tLOcBS033VTeeCN2NOFqa8+5u+8eBb3OOrHfFLQWD59/Xq68sv/MmiI0olfrAdXNNdeUP/6IcqyODivoCy+Mj1DlLWNBy9Sp0bLxxvVLrVX0tx94YHn//XL11d1uCvzWW/3rE92EL79c7y9jQevGUELRLUpBDzHmU1QV3KyA77yzPPdcvb+8Bf3kk3F7dJasRDVCz5wZ69TBNzYFrdLR1gx7jR12iPbttot9FfRRR5Xbby9vvx3jd2dpSw6tGZa9oFWUmg00TVUvNaV89FHsXH991HTTbeHCcuaZo32Hy1jQjU8+oaCHcZzl00/LeefV+xoyzzij3td1+uWXelBpqLyqoyroWbNiVJbbbovJWndCUy4nnRSn0qZFpxYMzfjaaRW0PuiLL0bIo+WHxrDqg6qCVvkqpPJ0xlzQGnovvjhWC08/HZ+iG7jpoOlFs0HzEVoeaF+zyt9/l4MOqvuo+hW7scEGS/+iBlHQwznOMmNGmTs3dg44IH4jVhepuk4qI331bdtsUx9VQWutcv/94cEHY2zTdN8c7SxZMk6cWC66qLzwQkwCDz1Uz9pNQZ9+eqzXB/OooH/9tRx9dOxXBa2dI4+Mxh13HGtBP/VUefzxoDzq3Cwkdt45jh5zTKyeRXfarbdGuyYQbVOm1N20bHjxxZoKvXpGNPoXNYiCHs5xll12qaf4W26J6920L++SQ8OS7g3t6FT6ydU+pKLUVpVmU9CTJkVj3zMWUdVqq56+NQUt+lk2Z0484HMtOdquvTZW6s0zikWL4nlLVe7Nr+S2qtCbgmbJYWI60bx55Yor4os+8cRu4/IWtMbphx+OncsuK6+91t9fVaJ1SKdV0Fpqa2C74Yb+njrP/PnddzUFvckm8YBPPxn/i4LWDHPVVd2X1U1+8MGxf++9cc5x43r6n3IKBf1fMJ3oggvi+Z2GpfYDf12nd9+N4bZtyy3ro4MFfddd9QCvKVujne6Q6mGcxjmNcOpf/fRsP7abNi16XnppPPHoLFmwakW+eHHZc8+6Q7ug5bTTYqK3F3T181QzQ7txwYLywAOxoxvp22/jT2t+Oh93XDyNVvKmoEf5ogZR0MOZTjR+fPzenzmzp1HXaXDTZa6ODhb02WfHLVH9N9vkyTFTa9Wr8tKtoulby9OqW99/rBxxRCxY9ekarbXUXriwHH5492hfQYt+etoLWqN+85i8/ecrefUMRAWqOUebov74YzzFU/W/+mq3oEf5ogZR0MPlJxhKA7Ouuup1n326j8aGUcUcdlgM7dWgvmLSCD11avc/xtdcc7T/gce/kp8AMMpPABjlJwCM8hMARvkJAKP8BIBRfgLAKD8BYJSfADDKTwAY5ScAjPITAEb5CQCj/ASAUX4CwCg/AWCUnwAwyk8AGOUnAIz+Ae76XaUet+GRAAAAAElFTkSuQmCC','base64'),green=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAPAAAACgCAIAAAC9uXYyAAAACXBIWXMAAA7EAAAOxAGVKw4bAAAJiElEQVR4nO3ZeWxUVR/G8XFBwX0P7vu+ocaImpAgwT0qmhijiUvUf4wxaoz7H+4a426MGjVqIrQgFChQqRYLZZFNCrRQLUUKQqVIW5YulLbgk568Jzdz2xHe/t78yJsv+YTc3nvmztOZ5557ZprJjMwA/z/8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvwTAIb8EwCG/BMAhvry4OMLjj9/8vlZO48ce+SlRZdqY+C4gZf9cFmWE8efGIYNKhoUd2r8cQXHZZ3n4NEHDy0ZOmLGiNMmnpbcrzOcUXhGck+/vH462+1lt1845cJ9Ru2TPHTxlIsVMrmnf35/PeNeI/fq8TcakD/gwNEH9njogPwDkr/IKRNOSZ9k/7z9deik8SelH67BCnNH2R3XTrv2mHHHJA/lfqHSDhlziMI492aP1ZcH6+3Z3rX9iO+PSO78tPrTuX/P1cYLi1/o2tG1qX1T0tvL3g7DmjuaWzpaws6t27fu3LlzYcPC+C7eOuPWhm0NTe1NZfVl9W31yzYtiyX4rPqzqXVTkxk0UqeqbKps62yra61TY+JRnXxN85pkR9UqPVe6tbps5m2c19HVsWPHjpn1M7OuIrli6hV64Obtm3VO/a/tVVtXDS4enBxz35z7tL+8sTzrsXpS7ezs6qzaVKU87Z3t7y5/Nx7N/UKlFawpuGf2Pf7V2TP15cH75e2nzj089+G4R/PQ+tb1jy18LLxPixsX9/ZYFTr5rqjKK7euHLlqpLbVNlX8iV+f2HvU3pnuCfi7Vd+p7mFkstB3zrxT5Xh0waNh5L6j9tWTqjfDSoaFAWqGBnz020fxiXostOZ1tVPPfvj3h+sOU7SuSOXOChwKraPhx/Mmn1dcV1yzpSY5puSvktkbZmvY2ZPOjjs1oerk+bX5h445NOxRPAV7tvzZ8GPuFyr52l7+w+WvV76u81PoXvXx8V+s+KJ0fWn8cchPQzTZ6B6a2c1CyzvL31nUsEgbuuHqPUvecy+YfIEKfdDogzKJQmvxsLZl7UtLX8o6s24RmtHDekC9ebXiVc27qmM42mOhtebRzli4MOaosUclx2QVWoZPG54cdmzBsfrdryq+asWWFa9UvBKHKfCSxiVZ6xNdhHM2zAnbu1hoXRh6EUSXKIXuVR8fHxocV8Af//7xtL+mZXbhfUoXeuKfE3V5ZLpXopqh82rztE5NPzAWWtVJtjA6s/BM7T994umZ7kLfVHrTh799WNFUofk700uh1cW7Z90df7x5+s2a5sP1E6ULrVJqmG5T4UfdUv7Y+oc23qh8Q52Ow6o3Vz8096Ecr+EuFjqqba6l0L3q+ylWN69+fOHjYVtT5oNzHwzbep9aO1rDpBKpXuGoCj1l7RTNyvJB1Qe6WetKiHVRvXQqFUiLTi0Y4vyaSRRaT7SuZV06j5YfmsPCE4VCq74KqTyZ3tfQ0TmTztEKQdN81v5QaE29z5Q/o9XC5LWT9Sy6gOMA3V50N4hPoeWBtnVVaFF+9Y9XhzFqv2JHh4057F9fqDQKnUvfT/Fm5ZvzN87XxpXFV+ozYniTwvukGumlTzp1wqnhqAqttcqXNV/K1yu/1tymGsWjme4lo1YCTy96evr66boJfLPym3DXjoV+4JcHtF5P51Ght3Vu0yyb+U+htXFj6Y3aeVbhWTkKrbapr+qWahqm86RQ6MI/C8euHivKo4+AcSGhy0BHb5l+i1bPoivt/ar3tV83EO0fWjI0DNOyYdaGWYGKHr4jyv1CpVHoXPp+inMnnRtu8e9Vvaf3O+7f3SWHpiVdG9rQqfSRK3lIpdRThGrGQg8uHqydWd+xiFqr/VpFZBKFFn0sK6svG1Q0qMdCnzzh5MqmSn2kC985pqWXHEmvVbymlXr8jqKlo6WutS7UPX5KTgpFj4VmyWHG5CzljeUvLn5RL/Rds+6KO3e30Jqnv135rTaeX/z8go0LssarJWGZGwutpbYmtreWvZU1UudZ2rQ0PioW+uixRzdsa9BaIl1oTerLNy3XxNzb99OZfyu07jAvL305/hgu8mtKrtH25ys+r9lS0y+vX3L8vXPupdD/EyZnefLXJ5vamzQtJb/w1/uklmi6TTph/AnhaLrQn/z+SZjgdcvWbKcrJHwZp5JphtP48NEz+bXdiBkjNPK58uf65/fPdC9YtSJv62y7aMpFYUCy0HL/L/frRp8u9PU/X6/F0rCSYWptlPU3mhyFDh9PdWdI7tR8/1XNV5nuC6mxvVG/WvzofNuM29Y0r1HyWOgcL1Qahc7F5CwDxw3U5/282rzkTr1PO1P/9DaHo+lCPzL/EV0S4c9sQ34aoju1Vr2a23Sp6Pat5WkYlvWHlRtKb9CCVc+u2VpL7erN1WpnPJpVaNFHz3Shn1r0lM6QJWsxk6PQmvXj1+TJX1/Jw3cgKqjuOXq4om7ZvmVJ4xK1f97GebHQOV6oNAqdi3+CXmhi1ruuvl5SdEn8aqw3asx1P1+nqT1M6nsmzdDDpw2PfxgfkD8gxwoH/yX/BIAh/wSAIf8EgCH/BIAh/wSAIf8EgCH/BIAh/wSAIf8EgCH/BIAh/wSAIf8EgCH/BIAh/wSAIf8EgCH/BIAh/wSAIf8EgCH/BICdfwD9Kj6Y8tM5vwAAAABJRU5ErkJggg==','base64');
 const get=await client(t,fx,async pdf=>{if(pdf.equals(first))return red;if(pdf.equals(newest))return green;throw Error('unexpected bytes')});
 const h=harness({rows:[row('demo',fx.a.version),row('demo',fx.b.version)],thumbResponder:async url=>get(url,'a')});
 for(let i=0;i<50&&h.created.length<2;i++)await wait(20);
 assert.equal(h.created.length,2);
 assert.equal(h.ids.rows.children.length,2);
 assert.ok(h.ids.rows.children.every(a=>a.querySelector('img').hidden===false));
 assert.deepEqual(fx.reads.sort((a,b)=>a-b),[fx.a.version,fx.b.version].sort((a,b)=>a-b));
 assert.equal(h.calls.filter(x=>x.includes('/pdf?')).length,0);
 fx.revoked=true;
 h.ids.year.onchange();
 for(let i=0;i<50&&h.ids.rows.children.length;i++)await wait(20);
 assert.equal(h.ids.rows.children.length,0);
 assert.equal(h.revoked.length,2);
 console.log('CROSS UI CONTRACT PASS: two exact revision images, no full PDF fetch, session 401 clears rows and URLs.');
});
