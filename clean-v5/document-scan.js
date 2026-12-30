// All pixels remain on device. No OCR, AI API, camera stream, or network.
const A4=[595.275591,841.889764];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const area=q=>Math.abs(q.reduce((a,p,i)=>a+p.x*q[(i+1)%q.length].y-p.y*q[(i+1)%q.length].x,0))/2;
export function validQuad(q,w,h){return Array.isArray(q)&&q.length===4&&q.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.y>=0&&p.x<=w-1&&p.y<=h-1)&&q.every((p,i)=>cross(p,q[(i+1)%4],q[(i+2)%4])>0.002*w*h)&&area(q)>0.05*w*h;}
export function fullCorners(w,h){return [{x:0,y:0},{x:w-1,y:0},{x:w-1,y:h-1},{x:0,y:h-1}];}
function hull(points){points.sort((a,b)=>a.x-b.x||a.y-b.y);let lo=[],hi=[];for(const p of points){while(lo.length>1&&cross(lo.at(-2),lo.at(-1),p)<=0)lo.pop();lo.push(p);}for(const p of [...points].reverse()){while(hi.length>1&&cross(hi.at(-2),hi.at(-1),p)<=0)hi.pop();hi.push(p);}return lo.slice(0,-1).concat(hi.slice(0,-1));}
function toQuad(poly){let q=[...poly];while(q.length>4){let idx=0,best=Infinity;for(let i=0;i<q.length;i++){const a=Math.abs(cross(q[(i+q.length-1)%q.length],q[i],q[(i+1)%q.length]));if(a<best){idx=i;best=a;}}q.splice(idx,1);}if(q.length!==4)return null;let i=0;for(let j=1;j<4;j++)if(q[j].x+q[j].y<q[i].x+q[i].y)i=j;q=q.slice(i).concat(q.slice(0,i));if(cross(q[0],q[1],q[2])<0)q=[q[0],q[3],q[2],q[1]];return q;}
function otsu(gray){const hist=new Uint32Array(256);let sum=0;for(const v of gray){hist[v]++;sum+=v;}let bg=0,bSum=0,max=-1,threshold=0;for(let i=0;i<256;i++){bg+=hist[i];if(!bg)continue;const fg=gray.length-bg;if(!fg)break;bSum+=i*hist[i];const b=bSum/bg,f=(sum-bSum)/fg,v=bg*fg*(b-f)**2;if(v>max){max=v;threshold=i;}}return threshold;}
export function detectPage(img){
 const {width:w,height:h,data}=img;if(w<40||h<40||w*h>500000)return null;
 const gray=new Uint8Array(w*h);let min=255,max=0;for(let i=0;i<gray.length;i++){const v=Math.round(.299*data[i*4]+.587*data[i*4+1]+.114*data[i*4+2]);gray[i]=v;min=Math.min(min,v);max=Math.max(max,v);}if(max-min<35)return null;
 const th=clamp(otsu(gray)+8,40,235),seen=new Uint8Array(gray.length),queue=new Int32Array(gray.length);let winner=null;
 // Largest bright connected internal region: do not guess when the image is
 // edge-to-edge, bright background, cluttered, too dark, or insufficiently rectangular.
 for(let k=0;k<gray.length;k++){if(seen[k]||gray[k]<th)continue;let a=0,b=1,border=0,points=[];seen[k]=1;queue[0]=k;
  while(a<b){const i=queue[a++],x=i%w,y=(i/w)|0;let edge=false;if(x<2||y<2||x>=w-2||y>=h-2)border++;
   for(const [nx,ny] of [[x-1,y],[x+1,y],[x,y-1],[x,y+1]]){if(nx<0||ny<0||nx>=w||ny>=h){edge=true;continue;}const j=ny*w+nx;if(gray[j]<th){edge=true;continue;}if(!seen[j]){seen[j]=1;queue[b++]=j;}}
   if(edge)points.push({x,y});
  }
  if(b<.13*w*h||b>.96*w*h||border>0.02*b||points.length<4)continue;
  const poly=hull(points),q=toQuad(poly);if(!q||!validQuad(q,w,h))continue;const qa=area(q),ha=area(poly);if(qa/ha<.82||b/qa<.70||b/qa>1.15)continue;
  // Require dark surroundings along the exterior; this rejects arbitrary
  // bright text regions or white frame pasted within a similarly bright surface.
  const center=q.reduce((z,p)=>({x:z.x+p.x/4,y:z.y+p.y/4}),{x:0,y:0});
  let good=0,count=0;
  for(let i=0;i<4;i++)for(let j=1;j<=5;j++){const f=j/6,p=q[i],r=q[(i+1)%4],x=p.x+(r.x-p.x)*f,y=p.y+(r.y-p.y)*f;const dx=x-center.x,dy=y-center.y,n=Math.hypot(dx,dy)||1,d=Math.max(3,Math.min(w,h)*.015);const sx=Math.round(x+dx/n*d),sy=Math.round(y+dy/n*d);if(sx>=0&&sy>=0&&sx<w&&sy<h){count++;if(gray[sy*w+sx]<th)good++;}}
  if(count<15||good/count<.7)continue;if(!winner||qa>winner.area)winner={corners:q,area:qa};
 }
 return winner?.corners||null;
}
function solve(A,b){const n=b.length;for(let i=0;i<n;i++){let p=i;for(let j=i+1;j<n;j++)if(Math.abs(A[j][i])>Math.abs(A[p][i]))p=j;if(Math.abs(A[p][i])<1e-9)throw Error('زوايا غير صالحة');[A[p],A[i]]=[A[i],A[p]];[b[p],b[i]]=[b[i],b[p]];const d=A[i][i];for(let j=i;j<n;j++)A[i][j]/=d;b[i]/=d;for(let k=0;k<n;k++)if(k!==i){const f=A[k][i];for(let j=i;j<n;j++)A[k][j]-=f*A[i][j];b[k]-=f*b[i];}}return b;}
export function rectify(img,q,maxSide=1600){
 const {width:w,height:h,data}=img;if(!validQuad(q,w,h))throw Error('حرّك الزوايا بحيث تكون حدود المستند صالحة.');
 const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),ww=(dist(q[0],q[1])+dist(q[3],q[2]))/2,hh=(dist(q[0],q[3])+dist(q[1],q[2]))/2,ratio=Math.min(1,maxSide/Math.max(ww,hh));const width=Math.max(10,Math.round(ww*ratio)),height=Math.max(10,Math.round(hh*ratio));const A=[],b=[];
 const dest=[[0,0],[1,0],[1,1],[0,1]];for(let i=0;i<4;i++){const [u,v]=dest[i],{x,y}=q[i];A.push([u,v,1,0,0,0,-u*x,-v*x],[0,0,0,u,v,1,-u*y,-v*y]);b.push(x,y);}const z=solve(A,b),out=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){const u=x/(width-1),v=y/(height-1),d=z[6]*u+z[7]*v+1,sx=clamp((z[0]*u+z[1]*v+z[2])/d,0,w-1),sy=clamp((z[3]*u+z[4]*v+z[5])/d,0,h-1),ix=Math.floor(sx),iy=Math.floor(sy),fx=sx-ix,fy=sy-iy,ir=Math.min(ix+1,w-1),ib=Math.min(iy+1,h-1),idx=(y*width+x)*4;for(let c=0;c<3;c++)out[idx+c]=data[(iy*w+ix)*4+c]*(1-fx)*(1-fy)+data[(iy*w+ir)*4+c]*fx*(1-fy)+data[(ib*w+ix)*4+c]*(1-fx)*fy+data[(ib*w+ir)*4+c]*fx*fy;out[idx+3]=255;}
 return {width,height,data:out};
}
// Small standards-compliant raster PDF generator. No JS/action/network object.
export function makeA4Pdf(pages){
 if(!Array.isArray(pages)||!pages.length||pages.length>3)throw Error('اختر من صفحة إلى ثلاث.');
 const enc=new TextEncoder(),parts=[],offsets=[0];let pos=0;
 const add=x=>{const a=typeof x==='string'?enc.encode(x):x;parts.push(a);pos+=a.byteLength;};
 add('%PDF-1.4\n');const object=(n,x)=>{offsets[n]=pos;add(n+' 0 obj\n');add(x);add('\nendobj\n');};
 object(1,'<< /Type /Catalog /Pages 2 0 R >>');object(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>3+i*3+' 0 R').join(' ')+'] >>');
 for(let i=0;i<pages.length;i++){const {jpeg,width,height}=pages[i];if(!(jpeg instanceof Uint8Array)||jpeg[0]!==255||jpeg[1]!==216||!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>2000||height>2000)throw Error('صورة غير صالحة');const p=3+i*3,sc=Math.min(A4[0]/width,A4[1]/height),ww=width*sc,hh=height*sc,x=(A4[0]-ww)/2,y=(A4[1]-hh)/2;
 object(p,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+A4.join(' ')+'] /Resources << /XObject << /Im0 '+(p+1)+' 0 R >> >> /Contents '+(p+2)+' 0 R >>');
 offsets[p+1]=pos;add((p+1)+' 0 obj\n<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+' >>\nstream\n');add(jpeg);add('\nendstream\nendobj\n');const cmd='q '+ww.toFixed(4)+' 0 0 '+hh.toFixed(4)+' '+x.toFixed(4)+' '+y.toFixed(4)+' cm /Im0 Do Q\n';object(p+2,'<< /Length '+enc.encode(cmd).length+' >>\nstream\n'+cmd+'endstream');}
 const xref=pos;add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');for(let i=1;i<offsets.length;i++)add(String(offsets[i]).padStart(10,'0')+' 00000 n \n');add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
 const pdf=new Blob(parts,{type:'application/pdf'});if(pdf.size>5*1024*1024)throw Error('حجم المستند كبير؛ قلل عدد الصفحات أو أعد التصوير.');return pdf;
}
const element=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const button=(text,fn)=>{const n=element('button',text);n.type='button';n.className='btn';n.onclick=fn;return n;};
const canvasOf=(w,h)=>{const c=element('canvas');c.width=w;c.height=h;return c;};
function imageDecode(file){
 if(!file||!/^image\/(?:jpeg|png|webp|heic|heif)$/i.test(file.type)||file.size>25*1024*1024)throw Error('اختر صورة واضحة لا تتجاوز ٢٥ ميغابايت.');
 const url=URL.createObjectURL(file);return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>{URL.revokeObjectURL(url);const scale=Math.min(1,2200/Math.max(img.naturalWidth,img.naturalHeight));const c=canvasOf(Math.round(img.naturalWidth*scale),Math.round(img.naturalHeight*scale));c.getContext('2d').drawImage(img,0,0,c.width,c.height);resolve(c);};img.onerror=()=>{URL.revokeObjectURL(url);reject(Error('تعذر قراءة الصورة؛ استخدم JPEG أو PNG.'));};img.src=url;});
}
const jpeg=async(c)=>{const b=await new Promise(r=>c.toBlob(r,'image/jpeg',.87));if(!b)throw Error('تعذر تجهيز الصورة');return {width:c.width,height:c.height,jpeg:new Uint8Array(await b.arrayBuffer())};};
export function mountDocumentScan(root,{onReady,onDirty,signal,maxPages=3}={}){
 const panel=element('details');panel.className='document-scan';panel.append(element('summary','مسح مستند بالكاميرا'));const body=element('div'),msg=element('p');msg.setAttribute('role','status');panel.append(body,msg);root.append(panel);const pages=[];let working=null,revision=0,disposed=false,busy=false;
 const capture=element('input'),picker=element('input');for(const i of [capture,picker]){i.type='file';i.accept='image/*';i.hidden=true;}capture.setAttribute('capture','environment');const supportsCamera=typeof navigator.mediaDevices?.getUserMedia==='function'||'capture' in capture;
 const controls=element('div');const cam=button('التقاط بالكاميرا',()=>capture.click()),file=button('اختيار صورة',()=>picker.click());controls.append(cam,file,capture,picker);body.append(controls);if(!supportsCamera)body.append(element('p','الكاميرا المباشرة غير متاحة هنا؛ اختر صورة من الجهاز. يمكنك أيضًا استخدام زر الالتقاط إن كان جهازك يدعمه.'));
 const editor=element('div'),list=element('div');body.append(editor,list);const status=s=>msg.textContent=s;
 const invalidate=()=>{revision++;onDirty?.(true);};
 function revoke(){working=null;editor.replaceChildren();}
 async function load(f){if(!f||busy||disposed)return;const r=++revision;busy=true;try{if(pages.length>=maxPages)throw Error('بلغت الحد الأقصى للصفحات. احذف صفحة لإضافة أخرى.');status('جارٍ قراءة الصورة محليًا…');const orig=await imageDecode(f);if(disposed||r!==revision)return;const scale=Math.min(1,500/Math.max(orig.width,orig.height));const small=canvasOf(Math.round(orig.width*scale),Math.round(orig.height*scale));small.getContext('2d').drawImage(orig,0,0,small.width,small.height);const q=detectPage(small.getContext('2d').getImageData(0,0,small.width,small.height));working={orig,q:q?q.map(p=>({x:p.x*(orig.width-1)/(small.width-1),y:p.y*(orig.height-1)/(small.height-1)})):fullCorners(orig.width,orig.height),detected:!!q};onDirty?.(true);edit();status(q?'تم اقتراح حدود المستند؛ راجع الزوايا.':'لم أتمكن من تحديد حدود موثوقة. اضبط الزوايا يدويًا أو استخدم الصورة كاملة.');}catch(e){status(e.message);}finally{busy=false;capture.value=picker.value='';}}
 capture.onchange=()=>load(capture.files[0]);picker.onchange=()=>load(picker.files[0]);capture.addEventListener('cancel',()=>status('لم تلتقط صورة. جرب اختيار صورة من الجهاز.'));picker.addEventListener('cancel',()=>status('لم تختر صورة.'));
 function edit(){editor.replaceChildren();const {orig}=working,wrap=element('div'),display=canvasOf(orig.width,orig.height);display.className='scan-editor';display.style.cssText='width:100%;max-width:600px;height:auto;touch-action:none;display:block';display.setAttribute('aria-label','تعديل زوايا المستند بالسحب');wrap.append(display);editor.append(element('p','اسحب الزوايا الأربع على حدود الورقة.'),wrap);const draw=()=>{const c=display.getContext('2d');c.drawImage(orig,0,0);const q=working.q,size=Math.max(13,orig.width/40);c.strokeStyle='#16a34a';c.lineWidth=size/5;c.beginPath();q.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));c.closePath();c.stroke();for(const p of q){c.fillStyle='white';c.strokeStyle='#075985';c.beginPath();c.arc(p.x,p.y,size,0,Math.PI*2);c.fill();c.stroke();}};draw();
  let drag=-1;const pt=e=>{const r=display.getBoundingClientRect();return {x:clamp((e.clientX-r.left)/r.width*(orig.width-1),0,orig.width-1),y:clamp((e.clientY-r.top)/r.height*(orig.height-1),0,orig.height-1)};};
  display.onpointerdown=e=>{e.preventDefault();const p=pt(e);drag=working.q.reduce((best,x,i,q)=>Math.hypot(x.x-p.x,x.y-p.y)<Math.hypot(q[best].x-p.x,q[best].y-p.y)?i:best,0);display.setPointerCapture(e.pointerId);};
  display.onpointermove=e=>{if(drag<0||!display.hasPointerCapture(e.pointerId))return;working.q[drag]=pt(e);draw();};display.onpointerup=display.onpointercancel=()=>{drag=-1;};
  editor.append(button('الصورة كاملة',()=>{working.q=fullCorners(orig.width,orig.height);draw();}),button('إعادة التصوير',()=>{revoke();capture.click();}),button('إلغاء الصفحة',()=>{revoke();}),button('معاينة الصفحة',async()=>{if(busy)return;busy=true;try{const corrected=rectify(orig.getContext('2d').getImageData(0,0,orig.width,orig.height),working.q),out=canvasOf(corrected.width,corrected.height);out.getContext('2d').putImageData(new ImageData(corrected.data,corrected.width,corrected.height),0,0);if(disposed)return;let preview=out,turns=0;const holder=element('div');function drawPreview(){let rotated=out;if(turns){rotated=canvasOf(turns%2?out.height:out.width,turns%2?out.width:out.height);const c=rotated.getContext('2d');c.translate(rotated.width/2,rotated.height/2);c.rotate(turns*Math.PI/2);c.drawImage(out,-out.width/2,-out.height/2);}preview=rotated;preview.style.cssText='width:100%;max-width:500px;height:auto';holder.replaceChildren(preview);}drawPreview();editor.replaceChildren(element('h4','راجع الصفحة بعد التصحيح'));editor.append(holder,button('تدوير ٩٠°',()=>{turns=(turns+1)%4;drawPreview();}),button('تعديل الزوايا',edit),button('اعتماد الصفحة',async()=>{if(busy||disposed)return;busy=true;try{const prepared=await jpeg(preview);if(disposed)return;pages.push({canvas:preview,...prepared});invalidate();revoke();paint();status('تمت إضافة الصفحة للمراجعة. لم يُرفع أي ملف.');}catch(e){status(e.message);}finally{busy=false;}}));}catch(e){status(e.message);}finally{busy=false;}}));
 }
 function paint(){list.replaceChildren(element('p',pages.length+' / '+maxPages+' صفحات'));for(const [i,p] of pages.entries()){const row=element('div'),thumbnail=canvasOf(100,Math.round(100*p.height/p.width));thumbnail.getContext('2d').drawImage(p.canvas,0,0,thumbnail.width,thumbnail.height);row.append(thumbnail,element('span','صفحة '+(i+1)),button('حذف الصفحة',()=>{pages.splice(i,1);invalidate();paint();}));list.append(row);}if(pages.length)list.append(button('اعتماد المستند PDF',()=>{if(disposed||working||busy)return status('اعتمد الصفحة الحالية أو ألغها أولًا.');try{const blob=makeA4Pdf(pages),f=new File([blob],'scan-A4.pdf',{type:'application/pdf'});onReady?.(f);pages.length=0;revoke();paint();panel.open=false;status('المستند جاهز للمرفق. لم يُرفع بعد.');}catch(e){status(e.message);}}));}
 paint();const dispose=()=>{disposed=true;revision++;pages.length=0;revoke();panel.remove();};signal?.addEventListener('abort',dispose,{once:true});return dispose;
}
