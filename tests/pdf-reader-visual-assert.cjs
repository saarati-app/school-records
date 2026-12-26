'use strict';
const assert=require('node:assert/strict'),{execFileSync}=require('node:child_process'),fs=require('node:fs'),path=require('node:path');
async function assertVisualPage(page,bytes,n,artifact,opts={}){
 const selector='dialog.pdf-reader [data-pdf-page="'+n+'"][data-rendered=true] canvas',canvas=page.locator(selector);
 await canvas.waitFor({timeout:60000});
 const reference=execFileSync('pdftoppm',['-f',String(n),'-l',String(n),'-singlefile','-scale-to','1800','-png','-'],{input:bytes,maxBuffer:16*1024*1024});
 const screenshot=await page.screenshot({scale:'css'});if(artifact){fs.mkdirSync(path.dirname(artifact),{recursive:true});fs.writeFileSync(artifact,screenshot);}
 const result=await page.evaluate(async({selector,ref,shot})=>{
  const c=document.querySelector(selector),slot=c.parentElement,sc=c.closest('.modal-content'),bar=sc.querySelector('.pdf-controls');
  const load=async b=>{const im=new Image();im.src='data:image/png;base64,'+b;await im.decode();return im;};
  const [expected,screen]=await Promise.all([load(ref),load(shot)]);
  const sample=(image,sx,sy,sw,sh,w=96,h=112,flip=false)=>{const x=document.createElement('canvas');x.width=w;x.height=h;const p=x.getContext('2d');p.fillStyle='white';p.fillRect(0,0,w,h);if(flip){p.translate(w,h);p.rotate(Math.PI);}p.drawImage(image,sx,sy,sw,sh,0,0,w,h);return p.getImageData(0,0,w,h).data;};
  const diff=(a,b)=>{let cost=0;for(let i=0;i<a.length;i++)if(i%4!==3)cost+=Math.abs(a[i]-b[i]);return cost/(a.length/4*3);};
  const markers=a=>{const W=96,H=112,N=W*H,out={};for(const key of ['red','blue']){const mask=new Uint8Array(N);for(let n=0;n<N;n++){const i=n*4,r=a[i],g=a[i+1],b=a[i+2];mask[n]=key==='red'?(r>180&&g<75&&b<75):(b>180&&g<75&&r<75);}let best={n:0,x:0,y:0};for(let start=0;start<N;start++){if(!mask[start])continue;const queue=[start];mask[start]=0;let count=0,x=0,y=0;for(let j=0;j<queue.length;j++){const p=queue[j],px=p%W,py=Math.floor(p/W);count++;x+=px;y+=py;for(const q of [px>0?p-1:-1,px<W-1?p+1:-1,py>0?p-W:-1,py<H-1?p+W:-1])if(q>=0&&mask[q]){mask[q]=0;queue.push(q);}}if(count>best.n)best={n:count,x:x/count,y:y/count};}out[key]=best;}return out;};
  const ink=a=>{let count=0;for(let i=0;i<a.length;i+=4)if(Math.min(a[i],a[i+1],a[i+2])<175)count++;return count/(a.length/4);};
  const fullRef=sample(expected,0,0,expected.naturalWidth,expected.naturalHeight),fullActual=sample(c,0,0,c.width,c.height),flipped=sample(expected,0,0,expected.naturalWidth,expected.naturalHeight,96,112,true);
  const rect=c.getBoundingClientRect(),sr=slot.getBoundingClientRect(),cr=sc.getBoundingClientRect(),br=bar.getBoundingClientRect();
  const left=Math.ceil(Math.max(0,rect.left,cr.left)),right=Math.floor(Math.min(innerWidth,rect.right,cr.right)),top=Math.ceil(Math.max(0,rect.top,cr.top,br.bottom)),bottom=Math.floor(Math.min(innerHeight,rect.bottom,cr.bottom));
  const visible={w:right-left,h:bottom-top};let screenDiff=null,screenFlip=null,visibleInk=0,visibleRefMarkers=null,visibleActualMarkers=null;
  if(visible.w>=50&&visible.h>=50){const sx=(left-rect.left)/rect.width*expected.naturalWidth,sy=(top-rect.top)/rect.height*expected.naturalHeight,sw=visible.w/rect.width*expected.naturalWidth,sh=visible.h/rect.height*expected.naturalHeight;const expectedVisible=sample(expected,sx,sy,sw,sh),seen=sample(screen,left,top,visible.w,visible.h);screenDiff=diff(expectedVisible,seen);screenFlip=diff(expectedVisible,sample(screen,left,top,visible.w,visible.h,96,112,true));visibleInk=ink(expectedVisible);visibleRefMarkers=markers(expectedVisible);visibleActualMarkers=markers(seen);}
  return {bitmapError:diff(fullRef,fullActual),invertedError:diff(flipped,fullActual),asymmetry:diff(fullRef,flipped),refMarkers:markers(fullRef),actualMarkers:markers(fullActual),visibleRefMarkers,visibleActualMarkers,screenError:screenDiff,screenFlippedError:screenFlip,visible,visibleInk,topInkRef:ink(sample(expected,0,0,expected.naturalWidth,expected.naturalHeight*.24)),topInkActual:ink(sample(c,0,0,c.width,c.height*.24)),width:rect.width,height:rect.height,slotW:sr.width,slotH:sr.height,inside:rect.left>=cr.left-2&&rect.right<=cr.right+2,intrinsicRatio:c.width/c.height,displayRatio:rect.width/rect.height,referenceRatio:expected.naturalWidth/expected.naturalHeight,transform:getComputedStyle(c).transform};
 },{selector,ref:reference.toString('base64'),shot:screenshot.toString('base64')});
 assert.ok(result.inside&&Math.abs(result.width-result.slotW)<=2&&Math.abs(result.height-result.slotH)<=2&&Math.abs(result.intrinsicRatio-result.displayRatio)<.015&&Math.abs(result.referenceRatio-result.intrinsicRatio)<.015&&result.transform==='none','page fit '+JSON.stringify(result));
 assert.ok(result.bitmapError<(opts.noisy?26:opts.pdfjs?18:8)&&(result.asymmetry<=2||result.bitmapError+Math.max(.5,result.asymmetry*.12)<result.invertedError),'upright original bitmap '+JSON.stringify(result));
 assert.ok(result.screenError!==null&&result.screenError<(opts.noisy?22:opts.pdfjs?18:10),'actual viewport pixels '+JSON.stringify(result));
 if(opts.noisy){for(const k of ['red','blue']){const expected=result.refMarkers[k],actual=result.actualMarkers[k];assert.ok(expected.n>20&&actual.n>20&&Math.abs(expected.x-actual.x)<=2&&Math.abs(expected.y-actual.y)<=2&&Math.abs(expected.n-actual.n)<expected.n*.2,'exact asymmetric marker orientation '+k+' '+JSON.stringify(result));const visibleExpected=result.visibleRefMarkers?.[k],visibleActual=result.visibleActualMarkers?.[k];if(visibleExpected?.n>15)assert.ok(visibleActual.n>15&&Math.abs(visibleExpected.x-visibleActual.x)<=2&&Math.abs(visibleExpected.y-visibleActual.y)<=2,'screen asymmetric marker '+k+' '+JSON.stringify(result));}}
 if(opts.minTopInk)assert.ok(result.topInkRef>=opts.minTopInk&&result.topInkActual>=opts.minTopInk,'Ministry header ink '+JSON.stringify(result));
 console.log('HANI_PDF_VISUAL_PIXEL_PROOF',path.basename(artifact||'page'),JSON.stringify(result));
 return result;
}
module.exports={assertVisualPage};