'use strict';
const {strict:assert}=require('node:assert'),{execFileSync}=require('node:child_process'),path=require('node:path'),fs=require('node:fs');
const normalize=s=>s.normalize('NFKC').replace(/[\p{Cf}\p{M}]/gu,'').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[ـ]/g,'');
const reverse=s=>Array.from(s).reverse().join('');
const hasWord=(s,w)=>s.includes(w)||s.includes(reverse(w));
const titleFound=(s,title)=>{const words=normalize(title).match(/\p{L}+/gu)||[];return words.filter(w=>w.length>=4).every(w=>hasWord(s,w))};
function verify(sample,catalog,plan,artifactDir,prefix){
 const pages=execFileSync('pdftotext',['-layout',sample,'-'],{encoding:'utf8'}).split('\f').filter(s=>s.trim()).map(normalize);
 const toc=plan.filter(p=>p.kind==='toc'||p.kind==='subtoc'),dividers=plan.filter(p=>p.kind==='divider'),items=plan.filter(p=>p.kind==='item'),subtoc=plan.filter(p=>p.kind==='subtoc');
 assert.equal(dividers.length,catalog.length);
 assert.equal(items.length,catalog.reduce((n,g)=>n+g.length-1,0));assert.ok(items.every(p=>p.subitems.length===1));assert.equal(subtoc.flatMap(p=>p.index).length,items.length);
 for(const c of dividers){const sectionIndex=subtoc.filter(p=>p.category===c.category);assert.equal(sectionIndex[0].pageNumber,c.pageNumber+1);const ordered=items.filter(p=>p.category===c.category);assert.deepEqual(ordered.map(p=>p.subitems[0]),catalog[c.category-1].slice(1).map((_,i)=>i+1));for(const [i,p] of ordered.entries()){assert.ok(p.html.includes(catalog[c.category-1][i+1]));if(i)assert.equal(p.pageNumber,ordered[i-1].pageNumber+1+ordered[i-1].sources.reduce((n,s)=>n+s.pages,0));}}
 // Actual text extraction includes blank original evidence pages, so use page-local
 // extraction rather than dropping those blank pages from the indexing.
 const physical=page=>normalize(execFileSync('pdftotext',['-f',String(page),'-l',String(page),'-layout',sample,'-'],{encoding:'utf8'}));
 const first=dividers[0].pageNumber,second=dividers[1].pageNumber;
 for(const [page,name] of [[1,'cover'],[2,'contents'],[first,'section-one'],[second,'section-two'],[subtoc[0].pageNumber,'subsection-contents'],[items[0].pageNumber,'first-item'],[items.find(p=>!p.sources.length).pageNumber,'empty-item']])execFileSync('pdftoppm',['-f',String(page),'-l',String(page),'-r','100','-png',sample,path.join(artifactDir,prefix+'-'+name)]);
 // WeasyPrint's Arabic contextual glyphs can have imperfect ToUnicode
 // maps in Poppler text extraction. Use actual numeric coordinates in the
 // page-number column, not OCR-like assumptions about Arabic font mapping.
 for(const t of toc){
  if(t.kind==='toc'){const actual=physical(t.pageNumber);assert.ok(titleFound(actual,'فهرس المحتويات'),actual);}
  const bbox=execFileSync('pdftotext',['-f',String(t.pageNumber),'-l',String(t.pageNumber),'-bbox',sample,'-'],{encoding:'utf8'});
  const numbers=[...bbox.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)]
    .map(m=>({x:Number(m[1]),y:Number(m[2]),label:normalize(m[5])})).filter(w=>w.x<105&&w.y>100&&/^\d+$/.test(w.label)).sort((a,b)=>a.y-b.y).map(w=>Number(w.label));
  assert.deepEqual(numbers,t.index.map(r=>r.page),'physically rendered page-number column on TOC '+t.pageNumber);
  for(const row of t.index){
   // Actual physical divider is validated by its unique rendered palette below.
   const match=t.kind==='toc'?dividers.find(p=>p.category===row.cat&&p.pageNumber===row.page):items.find(p=>p.category===row.cat&&p.subitems[0]===row.subcategory&&p.pageNumber===row.page);assert.ok(match?.html.includes(row.heading));
  }
 }
 // Extract category-specific source heading from trusted generated structure;
 // actual category/divider positions are validated via numbered pages + raster.
 for(const d of dividers)assert.ok(d.html.includes(catalog[d.category-1][0]));
  // Actual rendered background on EVERY category page, using an
 // independent raster at the planned physical page number. This detects
 // misplaced dividers even if Poppler's contextual Arabic text map is wrong.
 const palette=require('../server-development/teacher-portfolio-pdf.cjs').PALETTE;
 execFileSync('/usr/bin/python3',['-c','from PIL import Image; import sys,subprocess,io,json; sample=sys.argv[1]; rows=json.loads(sys.argv[2]); rgb=lambda s:tuple(int(s[i:i+2],16) for i in (1,3,5));\nfor page,hexcolor in rows:\n b=subprocess.run(["pdftoppm","-f",str(page),"-l",str(page),"-r","40","-png",sample],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,check=True).stdout; im=Image.open(io.BytesIO(b)).convert("RGB"); actual=im.getpixel((im.width//3,im.height//6)); expected=rgb(hexcolor); assert sum(abs(v-w) for v,w in zip(actual,expected))<20,(page,actual,expected)',sample,JSON.stringify([...dividers,...items].map(d=>[d.pageNumber,palette[d.category-1][1]]))]);
  return {physical,dividers};
}
module.exports={verify};