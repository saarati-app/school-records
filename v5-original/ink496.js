/* Shared signing capture: responsive surface, one active pointer, lossless transparent PNG.
 * New strokes are fitted into the existing 600 x 220 vector reference without
 * changing the persisted version-1 format or altering previously saved ink. */
(function(root){'use strict';
const REF_W=600,REF_H=220,BLUE='#194da6';
function installStyle(){
 if(typeof document==='undefined'||!document.head||document.getElementById('hani-responsive-signature-style'))return;
 const sheet=document.createElement('style');sheet.id='hani-responsive-signature-style';
 sheet.textContent=`@media screen{
 :where(main,section,article,form,fieldset,.panel,.listrow,.row,.toolbar,.form){min-inline-size:0;max-inline-size:100%}
 :where(button,input,select,textarea){max-inline-size:100%;min-inline-size:0;box-sizing:border-box}
 :where(button){overflow-wrap:anywhere}
 [data-hani-signature-pad]{display:block;box-sizing:border-box;inline-size:100%!important;max-inline-size:100%!important;min-inline-size:0!important;height:clamp(260px,46vh,440px)!important;height:clamp(260px,46dvh,440px)!important;touch-action:none!important;overscroll-behavior:contain;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;background:#fff}
 .hani-ink-control{display:flex!important;flex-wrap:wrap;align-items:center;gap:8px;max-inline-size:100%;font-size:14px;color:#174d43;margin:8px 0;box-sizing:border-box}
 .hani-ink-control input[type=range]{flex:1 1 120px;min-inline-size:0;max-inline-size:100%}
 .hani-ink-control input[type=checkbox]{width:22px!important;min-width:22px!important;height:22px!important;min-height:22px!important;display:inline-block!important;margin:0!important;padding:0!important;flex:none}
 html:has(dialog[open] [data-hani-signature-pad]),body:has(dialog[open] [data-hani-signature-pad]){overflow:hidden;overscroll-behavior:none}
 dialog:has([data-hani-signature-pad]){box-sizing:border-box;max-inline-size:calc(100vw - 16px);overscroll-behavior:contain;overflow-y:auto}
 }`;
 document.head.append(sheet);
}
installStyle();
function crop(c){let x=c.getContext('2d'),a=x.getImageData(0,0,c.width,c.height).data,l=c.width,r=-1,t=c.height,b=-1;for(let y=0;y<c.height;y++)for(let i=0;i<c.width;i++){let j=(y*c.width+i)*4;if(a[j+3]>24&&Math.min(a[j],a[j+1],a[j+2])<185){l=Math.min(l,i);r=Math.max(r,i);t=Math.min(t,y);b=Math.max(b,y)}}if(r<l)return null;let o=document.createElement('canvas');o.width=r-l+21;o.height=b-t+21;o.getContext('2d').drawImage(c,l,t,r-l+1,b-t+1,10,10,r-l+1,b-t+1);return o.toDataURL('image/png')}
const clamp=v=>Math.min(1,Math.max(0,v));
function pad(c,initial,onChange,options={}){
 installStyle();
 const ctx=c.getContext('2d');let generation=0,pointer=null,pointerKind=null,active=null,penUntil=0,legacy=null,legacyImage=null,logicalW=0,logicalH=0,fit=1,ox=0,oy=0,strokes=[];
 c.dataset.haniSignaturePad='1';c.setAttribute('aria-label',c.getAttribute('aria-label')||'لوحة التوقيع الشخصي');
 c.style.touchAction='none';c.style.userSelect='none';c.style.webkitUserSelect='none';c.style.webkitTouchCallout='none';
 c.oncontextmenu=e=>e.preventDefault();
 let label=document.createElement('label');label.className='hani-ink-control';label.textContent='سماكة القلم (للخطوط الجديدة) ';let slider=document.createElement('input');slider.type='range';slider.min='2';slider.max='9';slider.step='.2';slider.value='5.2';slider.setAttribute('aria-label','سماكة القلم');label.append(slider);c.before(label);
 let penLabel=document.createElement('label'),pen=document.createElement('input');penLabel.className='hani-ink-control';pen.type='checkbox';penLabel.append(pen,document.createTextNode(' القلم فقط (تجاهل اللمس)'));c.before(penLabel);
 function layout(){
  const w=c.clientWidth,h=c.clientHeight;if(!w||!h)return false;
  const previousW=logicalW,previousH=logicalH;
  if(!logicalW||(!strokes.length&&!legacyImage&&!active)){logicalW=w;logicalH=h;}
  const d=Math.min(6,3600/w,2400/h),nw=Math.max(1,Math.round(w*d)),nh=Math.max(1,Math.round(h*d));
  if(c.width===nw&&c.height===nh&&fit>0&&logicalW===previousW&&logicalH===previousH)return true;
  if(c.width!==nw)c.width=nw;if(c.height!==nh)c.height=nh;fit=Math.min(c.width/logicalW,c.height/logicalH);ox=(c.width-logicalW*fit)/2;oy=(c.height-logicalH*fit)/2;redraw();return true;
 }
 function configure(stroke){ctx.setTransform(fit,0,0,fit,ox,oy);ctx.lineWidth=stroke.width*logicalW;ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle=BLUE;ctx.fillStyle=BLUE}
 function dot(stroke,p){configure(stroke);ctx.beginPath();ctx.arc(p[0]*logicalW,p[1]*logicalH,ctx.lineWidth/2,0,2*Math.PI);ctx.fill()}
 function segment(stroke,a,b){configure(stroke);ctx.beginPath();ctx.moveTo(a[0]*logicalW,a[1]*logicalH);ctx.lineTo(b[0]*logicalW,b[1]*logicalH);ctx.stroke()}
 function redraw(){
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,c.width,c.height);
  if(legacyImage){ctx.setTransform(fit,0,0,fit,ox,oy);const f=Math.min(logicalW/legacyImage.width,logicalH/legacyImage.height);ctx.drawImage(legacyImage,(logicalW-legacyImage.width*f)/2,(logicalH-legacyImage.height*f)/2,legacyImage.width*f,legacyImage.height*f);}
  for(const s of strokes){if(!s.points.length)continue;dot(s,s.points[0]);for(let i=1;i<s.points.length;i++)segment(s,s.points[i-1],s.points[i]);}
 }
 layout();
 if(typeof ResizeObserver==='function'){const observer=new ResizeObserver(()=>{if(!c.isConnected){observer.disconnect();return}layout()});observer.observe(c)}
 else root.addEventListener('resize',layout);
 if(initial){let im=new Image(),n=generation;im.onload=()=>{if(n!==generation||!im.width||!im.height)return;legacy=initial;legacyImage=im;layout();redraw()};im.src=initial}
 function pt(e){let r=c.getBoundingClientRect();const x=(e.clientX-r.left-c.clientLeft)*c.width/Math.max(1,c.clientWidth),y=(e.clientY-r.top-c.clientTop)*c.height/Math.max(1,c.clientHeight);return [clamp((x-ox)/(logicalW*fit)),clamp((y-oy)/(logicalH*fit))]}
 function suppress(e){if(e.cancelable)e.preventDefault();e.stopPropagation()}
 for(const name of ['touchstart','touchmove'])c.addEventListener(name,suppress,{passive:false});
 function release(id){try{if(c.hasPointerCapture(id))c.releasePointerCapture(id)}catch{}}
 function abandonTouch(){const old=pointer;pointer=null;pointerKind=null;if(active){strokes=strokes.filter(s=>s!==active);active=null;redraw()}if(old!==null)release(old)}
 c.onpointerdown=e=>{
  suppress(e);if(e.button!==0||options.canDraw?.()===false||strokes.length>=100||strokes.reduce((n,s)=>n+s.points.length,0)>=12000||!layout())return;
  const kind=e.pointerType||'mouse',now=performance.now();
  if(kind==='touch'&&(pen.checked||now<penUntil))return;
  if(pointer!==null){if(kind==='pen'&&pointerKind==='touch')abandonTouch();else return;}
  if(kind==='pen')penUntil=now+900;
  generation++;pointer=e.pointerId;pointerKind=kind;try{c.setPointerCapture(pointer)}catch{}
  const p=pt(e),visibleScale=fit*Math.max(1,c.clientWidth)/c.width;
  active={width:Number(slider.value)/Math.max(1,logicalW*visibleScale),points:[p]};strokes.push(active);dot(active,p)
 };
 c.onpointermove=e=>{
  suppress(e);if(pointer===null||e.pointerId!==pointer||!active||options.canDraw?.()===false)return;
  if(pointerKind==='pen')penUntil=performance.now()+900;
  const samples=e.getCoalescedEvents?.();for(const ev of samples?.length?samples:[e]){
   if(active.points.length>=1200||strokes.reduce((n,s)=>n+s.points.length,0)>=12000)break;const p=pt(ev),prev=active.points[active.points.length-1];if(p[0]!==prev[0]||p[1]!==prev[1]){active.points.push(p);segment(active,prev,p)}
  }
 };
 function finish(e){
  suppress(e);if(pointer===null||e.pointerId!==pointer)return;
  const old=pointer;if(pointerKind==='pen')penUntil=performance.now()+900;
  pointer=null;pointerKind=null;active=null;release(old);onChange?.(crop(c))
 }
 c.onpointerup=c.onpointercancel=c.onlostpointercapture=finish;
 // Canonical 600x220 is the existing central preview geometry. Fit rather
 // than stretching coordinates from the responsive surface; old vector ink
 // has exactly its original interpretation and approved PDF bytes never change.
 function vector(){
  if(!strokes.length)return {version:1,legacy:!!legacy,strokes:[]};
  let minX=logicalW,minY=logicalH,maxX=0,maxY=0;
  for(const s of strokes){const radius=s.width*logicalW/2;for(const [x,y] of s.points){minX=Math.min(minX,x*logicalW-radius);maxX=Math.max(maxX,x*logicalW+radius);minY=Math.min(minY,y*logicalH-radius);maxY=Math.max(maxY,y*logicalH+radius)}}
  // Fit the actual ink with generous padding, using minimum bounds so a
  // tiny dot or mark is never magnified to consume the entire print slot.
  const w=Math.max(logicalW*.45,maxX-minX),h=Math.max(logicalH*.3,maxY-minY),cx=(minX+maxX)/2,cy=(minY+maxY)/2;
  const scale=Math.min((REF_W*.92)/Math.max(1,w),(REF_H*.9)/Math.max(1,h));
  return {version:1,legacy:!!legacy,strokes:strokes.map(s=>({width:s.width*logicalW*scale/REF_W,points:s.points.map(([x,y])=>[clamp(.5+(x*logicalW-cx)*scale/REF_W),clamp(.5+(y*logicalH-cy)*scale/REF_H)])}))}
 }
 const image=()=>strokes.length||legacyImage?crop(c):null;
 return {vector,active:()=>pointer!==null,hasInk:()=>strokes.length>0,get:()=>image()||'',value:image,image,clear:()=>{generation++;const old=pointer;pointer=null;pointerKind=null;active=null;strokes=[];legacy=null;legacyImage=null;if(old!==null)release(old);redraw();onChange?.(null)}}
}
root.SchoolInk496=Object.freeze({crop,pad});})(globalThis);
