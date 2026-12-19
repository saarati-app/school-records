const assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const cat=JSON.parse(fs.readFileSync('hani-v6-catalog.json','utf8'));
const legacy=JSON.parse(fs.readFileSync('catalog4990.js','utf8').match(/window.schoolCatalog4990=(\[[^\n]+\]);/)[1]);
const embedded=JSON.parse(fs.readFileSync('pdf4984.js','utf8').match(/const catalog=(\[[^\n]+\]);/)[1]);
assert.equal(cat.length,38);assert.equal(legacy.length,38);assert.equal(embedded.length,38);assert.equal(new Set(cat.map(x=>x.id)).size,38);
for(const x of cat){const d=fs.readFileSync(x.localPath);assert.equal(d.length,x.bytes);assert.equal(crypto.createHash('sha1').update('blob '+d.length+'\0').update(d).digest('hex'),x.sha);const v=legacy.find(y=>y.id===Number(x.id.slice(1)));assert.equal(v.path,x.localPath);assert.equal(v.original,x.localPath);assert.ok(fs.existsSync(v.enhanced));assert.ok(embedded.some(y=>y.path===x.localPath&&y.name===x.title));}
console.log('38 catalog mappings and hashes verified');
