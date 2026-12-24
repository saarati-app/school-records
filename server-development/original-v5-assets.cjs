'use strict';
// Frozen original V5 UI only. Use the existing exclusive owner gate; never
// import the prior cloud credentials or enable a service worker that caches
// authenticated responses. No database operation or developed UI is involved.
const fs=require('node:fs'),path=require('node:path');
const prefix='/api/signing/v5-original/';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.pdf':'application/pdf','.webmanifest':'application/manifest+json'};
function originalV5Assets(root=path.join(__dirname,'..','v5-original'),{retirementHistory=false}={}){
  const out=Object.create(null);
  const include=(rel)=>{
    const file=path.join(root,rel),type=types[path.extname(rel)];
    if(!type||fs.realpathSync(file)!==path.join(fs.realpathSync(root),rel))throw Error('Unexpected original V5 asset');
    let body=fs.readFileSync(file);
    if(rel==='index.html'&&retirementHistory){
      let html=body.toString('utf8');
      const replace=(before,after)=>{if(html.split(before).length!==2)throw Error('Original V5 retirement history integration anchor changed');html=html.replace(before,()=>after)};
      replace("const name=id=>db.staff.find(p=>p.id===id)?.name||(id==='principal'?db.director:id||'غير مسند');","const retiredProfile2026=id=>(db.rawRetiredStaff2026||[]).find(x=>String(x.id)===String(id))?.profile;const historyStaff2026=()=>[...db.staff,...(db.rawRetiredStaff2026||[]).map(x=>x.profile).filter(p=>p&&!db.staff.some(a=>String(a.id)===String(p.id)))];const name=id=>db.staff.find(p=>p.id===id)?.name||retiredProfile2026(id)?.name||(id==='principal'?db.director:id||'غير مسند');");
      replace("...db.staff.flatMap(p=>[...(db.events.some(e=>e.absent===p.id)?[teacherDoc(p.id,'inquiries')]:[])","...historyStaff2026().flatMap(p=>[...(db.events.some(e=>e.absent===p.id)?[teacherDoc(p.id,'inquiries')]:[])");
      replace("p=db.staff.find(p=>p.id===id)||{name:name(id)},title=","p=db.staff.find(p=>p.id===id)||retiredProfile2026(id)||{name:name(id)},title=");
      body=Buffer.from(require('./raw-signature-surface.cjs').apply(html));
    }
    out[prefix+rel]={type,body};
  };
  for(const item of fs.readdirSync(root,{withFileTypes:true})){
    if(!item.isFile()||!types[path.extname(item.name)]||/^(?:workspace\d+\.html|sw\.js|portal-config\.js)$/.test(item.name))continue;
    include(item.name);
  }
  for(const rel of fs.readdirSync(path.join(root,'templates4985'))){
    // Legacy form bytes stay in Git and archival storage, but the active
    // original V5 surface serves approved identities only.
    if(/^identity-\d{2}\.pdf$/.test(rel)&&!/^identity-0[67]\.pdf$/.test(rel))include('templates4985/'+rel);
  }
  // Narrow, owner-protected allowlist of unsigned static template previews in
  // the sibling repository directory. No archive bytes or request-derived paths.
  const previewRoot=path.join(path.dirname(root),'template-previews');
  const previewNames=[3,4,...Array.from({length:25},(_,i)=>12+i),39,40,41,42].map(n=>'identity-'+String(n).padStart(2,'0')+'.jpg').concat(['accountability.jpg','waiting.jpg']);
  for(const name of previewNames){
    const file=path.join(previewRoot,name),real=fs.realpathSync(file);
    if(real!==path.join(fs.realpathSync(previewRoot),name))throw Error('Unexpected original preview asset');
    const body=fs.readFileSync(real);
    if(body.length>1024*1024||body[0]!==0xff||body[1]!==0xd8||body[2]!==0xff)throw Error('Invalid original preview asset');
    out[prefix+'template-previews/'+name]={type:'image/jpeg',body};
  }
  const pageRoot=path.join(root,'template-page-previews'),manifestPath=path.join(pageRoot,'manifest.json');
  if(fs.existsSync(manifestPath)){const manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8')),sha=require('node:crypto').createHash;const clean={};for(const [asset,entry] of Object.entries(manifest)){if(/^template-\d{2}$/.test(asset)||/^identity-0[67]$/.test(asset))continue;if(!/^identity-\d{2}$/.test(asset)||!Array.isArray(entry.pages)||!entry.pages.length||entry.pages.length>100||sha('sha256').update(fs.readFileSync(path.join(root,'templates4985',asset+'.pdf'))).digest('hex')!==entry.pdfSha256)throw Error('Invalid template preview provenance');const pattern=new RegExp('^'+asset+'-\\d+\\.jpg$');for(const name of entry.pages){if(!pattern.test(name))throw Error('Unexpected template page');const file=path.join(pageRoot,name);if(fs.realpathSync(file)!==path.join(fs.realpathSync(pageRoot),name))throw Error('Unexpected template preview path');const body=fs.readFileSync(file);if(body.length>2*1024*1024||body[0]!==255||body[1]!==216||body[2]!==255)throw Error('Invalid template JPEG');out[prefix+'template-page-previews/'+name]={type:'image/jpeg',body}}clean[asset]=entry;}out[prefix+'template-page-previews/manifest.json']={type:'application/json; charset=utf-8',body:Buffer.from(JSON.stringify(clean))};}
  out[prefix+'portal-config.js']={type:types['.js'],body:Buffer.from('window.SCHOOL_CLOUD={};\n')};
  return out;
}
module.exports={originalV5Assets,prefix};
