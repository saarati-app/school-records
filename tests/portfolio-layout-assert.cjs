'use strict';
const {strict:assert}=require('node:assert'),{execFileSync}=require('node:child_process'),path=require('node:path'),fs=require('node:fs');
const normalize=s=>s.normalize('NFKC').replace(/[\p{Cf}\p{M}]/gu,'').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[ـ]/g,'');
const reverse=s=>Array.from(s).reverse().join('');
const hasWord=(s,w)=>s.includes(w)||s.includes(reverse(w));
const titleFound=(s,title)=>{const words=normalize(title).match(/\p{L}+/gu)||[];return words.filter(w=>w.length>=4).every(w=>hasWord(s,w))};
function verify(sample,catalog,plan,artifactDir,prefix){
 const pages=execFileSync('pdftotext',['-layout',sample,'-'],{encoding:'utf8'}).split('\f').filter(s=>s.trim()).map(normalize);
 const toc=plan.filter(p=>p.kind==='toc'),dividers=plan.filter(p=>p.kind==='divider');
 assert.equal(dividers.length,catalog.length);
 assert.equal(plan.filter(p=>p.kind==='rubric'||p.kind==='item').flatMap(p=>p.subitems).length,catalog.reduce((n,g)=>n+g.length-1,0));
 // Actual text extraction includes blank original evidence pages, so use page-local
 // extraction rather than dropping those blank pages from the indexing.
 const physical=page=>normalize(execFileSync('pdftotext',['-f',String(page),'-l',String(page),'-layout',sample,'-'],{encoding:'utf8'}));
 const first=dividers[0].pageNumber,second=dividers[1].pageNumber;
 for(const [page,name] of [[1,'cover'],[2,'contents'],[first,'section-one'],[second,'section-two']])execFileSync('pdftoppm',['-f',String(page),'-l',String(page),'-r','100','-png',sample,path.join(artifactDir,prefix+'-'+name)]);
 // WeasyPrint's Arabic contextual glyphs can have imperfect ToUnicode
 // maps in Poppler text extraction. Use actual numeric coordinates in the
 // page-number column, not OCR-like assumptions about Arabic font mapping.
 for(const t of toc){
  const actual=physical(t.pageNumber);assert.ok(titleFound(actual,'فهرس المحتويات'),actual);
  const bbox=execFileSync('pdftotext',['-f',String(t.pageNumber),'-l',String(t.pageNumber),'-bbox',sample,'-'],{encoding:'utf8'});
  const numbers=[...bbox.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)]
    .map(m=>({x:Number(m[1]),y:Number(m[2]),label:normalize(m[5])})).filter(w=>w.x<105&&w.y>100&&/^\d+$/.test(w.label)).sort((a,b)=>a.y-b.y).map(w=>Number(w.label));
  assert.deepEqual(numbers,t.index.map(r=>r.page),'physically rendered page-number column on TOC '+t.pageNumber);
  for(const row of t.index){
   const divider=physical(row.page);assert.ok(new RegExp('(?:^|\\D)'+row.page+'(?:$|\\D)').test(divider),'divider page label '+row.page+': '+divider);
   assert.ok(plan.find(p=>p.kind==='divider'&&p.category===row.cat&&p.pageNumber===row.page)?.html.includes(row.heading));
  }
 }
 // Extract category-specific source heading from trusted generated structure;
 // actual category/divider positions are validated via numbered pages + raster.
 for(const d of dividers)assert.ok(d.html.includes(catalog[d.category-1][0]));
  const named=n=>path.join(artifactDir,fs.readdirSync(artifactDir).find(f=>f.startsWith(prefix+'-'+n+'-')&&f.endsWith('.png')));
 // Actual rendered section background, not CSS declaration alone.
 const palette=require('../server-development/teacher-portfolio-pdf.cjs').PALETTE;
 execFileSync('/usr/bin/python3',['-c','from PIL import Image; import sys; imgs=[Image.open(p).convert("RGB") for p in sys.argv[1:3]]; rgb=lambda s:tuple(int(s[i:i+2],16) for i in (1,3,5)); expected=[rgb(p) for p in sys.argv[3:5]]; a=[im.getpixel((im.width//3,im.height//6)) for im in imgs]; assert all(sum(abs(v-w) for v,w in zip(x,y))<20 for x,y in zip(a,expected)),(a,expected); assert a[0]!=a[1]',named('section-one'),named('section-two'),palette[0][1],palette[1][1]]);
 return {physical,dividers};
}
module.exports={verify};