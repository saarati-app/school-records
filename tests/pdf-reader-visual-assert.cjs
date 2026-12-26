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
  const ink=a=>{let count=0;for(let i=0;i<a.length;i+=4)if(Math.min(a[i],a[i+1],a[i+2])<175)count++;return count/(a.length/4);};
  const fullRef=sample(expected,0,0,expected.naturalWidth,expected.naturalHeight),fullActual=sample(c,0,0,c.width,c.height),flipped=sample(expected,0,0,expected.naturalWidth,expected.naturalHeight,96,112,true);
  const rect=c.getBoundingClientRect(),sr=slot.getBoundingClientRect(),cr=sc.getBoundingClientRect(),br=bar.getBoundingClientRect();
  const left=Math.ceil(Math.max(0,rect.left,cr.left)),right=Math.floor(Math.min(innerWidth,rect.right,cr.right)),top=Math.ceil(Math.max(0,rect.top,cr.top,br.bottom)),bottom=Math.floor(Math.min(innerHeight,rect.bottom,cr.bottom));
  const visible={w:right-left,h:bottom-top};let screenDiff=null,screenFlip=null,visibleInk=0;
  if(visible.w>=50&&visible.h>=50){const sx=(left-rect.left)/rect.width*expected.naturalWidth,sy=(top-rect.top)/rect.height*expected.naturalHeight,sw=visible.w/rect.width*expected.naturalWidth,sh=visible.h/rect.height*expected.naturalHeight;const expectedVisible=sample(expected,sx,sy,sw,sh),seen=sample(screen,left,top,visible.w,visible.h);screenDiff=diff(expectedVisible,seen);screenFlip=diff(expectedVisible,sample(screen,left,top,visible.w,visible.h,96,112,true));visibleInk=ink(expectedVisible);}
  return {bitmapError:diff(fullRef,fullActual),invertedError:diff(flipped,fullActual),asymmetry:diff(fullRef,flipped),screenError:screenDiff,screenFlippedError:screenFlip,visible,visibleInk,topInkRef:ink(sample(expected,0,0,expected.naturalWidth,expected.naturalHeight*.24)),topInkActual:ink(sample(c,0,0,c.width,c.height*.24)),width:rect.width,height:rect.height,slotW:sr.width,slotH:sr.height,inside:rect.left>=cr.left-2&&rect.right<=cr.right+2,intrinsicRatio:c.width/c.height,displayRatio:rect.width/rect.height,referenceRatio:expected.naturalWidth/expected.naturalHeight,transform:getComputedStyle(c).transform};
 },{selector,ref:reference.toString('base64'),shot:screenshot.toString('base64')});
 assert.ok(result.inside&&Math.abs(result.width-result.slotW)<=2&&Math.abs(result.height-result.slotH)<=2&&Math.abs(result.intrinsicRatio-result.displayRatio)<.015&&Math.abs(result.referenceRatio-result.intrinsicRatio)<.015&&result.transform==='none','page fit '+JSON.stringify(result));
 assert.ok(result.bitmapError<(opts.pdfjs?18:8)&&(result.asymmetry<=2||result.bitmapError+Math.max(.5,result.asymmetry*.12)<result.invertedError),'upright original bitmap '+JSON.stringify(result));
 assert.ok(result.screenError!==null&&result.screenError<(opts.pdfjs?18:10),'actual viewport pixels '+JSON.stringify(result));
 if(opts.minTopInk)assert.ok(result.topInkRef>=opts.minTopInk&&result.topInkActual>=opts.minTopInk,'Ministry header ink '+JSON.stringify(result));
 console.log('HANI_PDF_VISUAL_PIXEL_PROOF',path.basename(artifact||'page'),JSON.stringify(result));
 return result;
}
module.exports={assertVisualPage};