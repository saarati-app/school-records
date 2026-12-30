// Browser-only Arabic OCR; book pixels/text never leave the browser.
export const toLines=text=>String(text||'').normalize('NFKC')
 .replace(/[\p{Cf}\u0640]/gu,'').split(/\r?\n/).map(l=>l.replace(/[\p{Cc}]/gu,' ').replace(/\s+/g,' ').trim()).filter(Boolean);
const folding=s=>s.normalize('NFKC').replace(/[\p{M}\p{Cf}\u0640]/gu,'').replace(/[أإآٱ]/g,'ا');
export function textQuality(lines){
 const value=lines.join('\n'),raw=[...value],letters=raw.filter(x=>/\p{L}/u.test(x)).length;
 const bad=raw.filter(x=>/[\p{Co}\uFFFD]/u.test(x)).length;
 const ar=raw.filter(x=>/\p{Script=Arabic}/u.test(x)&&/\p{L}/u.test(x)).length;
 // This is only a signal that OCR is useful; it does not prove comprehension.
 const suspicious=bad>0||letters>=12&&ar/letters<0.45||value.length<12||letters<4;
 return {value,suspicious,arabicLetters:ar,bad};
}
export function proposedHeading(lines){
 for(let i=0;i<lines.length;i++){
  const line=lines[i],normal=folding(line);
  // Explicit lesson label only. Never treat an arbitrary heading or a numbered
  // exercise as a lesson. OCR may omit a hyphen or move the title to next line.
  const match=normal.match(/^الدرس\s*(?:[:：–—-]\s*|\s+)(.{2,120})$/u);
  if(match&&!/^(?:\d+|[٠-٩]+)$/.test(match[1]))return line;
  if(/^الدرس\s*[:：–—-]?$/.test(normal)&&lines[i+1]&&lines[i+1].length<=120)return 'الدرس '+lines[i+1];
 }
 return null;
}
export function proposedOutcomes(lines){
 const outcomes=[];
 for(const l of lines){const normalized=folding(l),m=normalized.match(/^(?:ناتج التعلم|هدف التعلم|اهداف التعلم)\s*[:：–—-]\s*(.{2,220})$/u);
 if(m&&m[1].length>=10&&m[1].split(/\s+/).length>=3)outcomes.push(l.replace(/^[^:：–—-]+[:：–—-]\s*/,''));}
 return outcomes;
}
export async function createLocalArabicOCR({signal,progress=()=>{}}={}){
 const root=new URL('/hani-pdf-engine/ocr/',location.origin).href;
 const {default:engine}=await import(root+'tesseract.esm.min.js');
 let worker,closed=false;
 try{
  worker=await engine.createWorker('ara',1,{workerPath:root+'worker.min.js',corePath:root+'core/',langPath:root+'lang/',workerBlobURL:false,cacheMethod:'none',logger:e=>progress(e.status,e.progress)});
  if(signal?.aborted)throw Error('تم إلغاء القراءة.');
  await worker.setParameters({tessedit_pageseg_mode:engine.PSM.AUTO,preserve_interword_spaces:'0'});
 }catch(e){await worker?.terminate().catch(()=>{});throw e;}
 const cancel=()=>{closed=true;void worker.terminate().catch(()=>{});};signal?.addEventListener('abort',cancel,{once:true});
 return {async recognizePage(pg){
  if(closed||signal?.aborted)throw Error('تم إلغاء القراءة.');
  const base=pg.getViewport({scale:1}),scale=Math.min(3.0,Math.sqrt(6400000/(base.width*base.height)));
  const viewport=pg.getViewport({scale}),canvas=document.createElement('canvas');
  canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
  try{
   const render=pg.render({canvasContext:canvas.getContext('2d',{alpha:false}),viewport,background:'rgb(255,255,255)'});
   const abortRender=()=>render.cancel();signal?.addEventListener('abort',abortRender,{once:true});
   try{await render.promise;}finally{signal?.removeEventListener('abort',abortRender);}
   if(closed||signal?.aborted)throw Error('تم إلغاء القراءة.');
   const recognize=async mode=>{await worker.setParameters({tessedit_pageseg_mode:mode});const {data}=await worker.recognize(canvas);const lines=toLines(data.text),quality=textQuality(lines);return {lines,confidence:data.confidence,usable:!quality.suspicious&&data.confidence>=70,arabicLetters:quality.arabicLetters};};
   const first=await recognize(engine.PSM.AUTO);if(first.usable)return first;
   // Image-rich first-grade pages frequently lack a conventional text block.
   // A sparse second pass is selected only if it improves a weak first pass.
   const second=await recognize(engine.PSM.SPARSE_TEXT);
   return second.usable||second.arabicLetters>first.arabicLetters&&second.confidence>=first.confidence?second:first;
  }finally{canvas.width=0;canvas.height=0;}
 },async close(){signal?.removeEventListener('abort',cancel);if(!closed){closed=true;await worker.terminate();}}};
}
