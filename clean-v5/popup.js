export function positionPopup(box,trigger,pop,{width:preferred=272}={}){
 let release=()=>{};
 box.addEventListener('toggle',()=>{
  release();if(!box.open)return;
  const controller=new AbortController(),signal=controller.signal,vv=window.visualViewport;let frame=0;
  const place=()=>{frame=0;if(!box.open||!box.isConnected){release();return}
   const x=vv?.offsetLeft||0,y=vv?.offsetTop||0,w=vv?.width||document.documentElement.clientWidth,h=vv?.height||document.documentElement.clientHeight,edge=8;
   const a=trigger.getBoundingClientRect(),width=Math.min(preferred,Math.max(1,w-2*edge)),left=Math.min(x+w-edge-width,Math.max(x+edge,a.right-width));
   pop.style.width=width+'px';const below=Math.max(0,y+h-edge-a.bottom-4),above=Math.max(0,a.top-y-edge-4),natural=pop.scrollHeight+2,up=natural>below&&above>below,room=Math.max(1,up?above:below);
   pop.style.left=left+'px';pop.style.maxHeight=Math.max(1,Math.min(h-2*edge,room))+'px';pop.style.top=(up?Math.max(y+edge,a.top-4-Math.min(natural,room)):Math.min(y+h-edge-1,Math.max(y+edge,a.bottom+4)))+'px';
  };
  const queue=()=>{if(!frame)frame=requestAnimationFrame(place)};
  const mutation=new MutationObserver(()=>{if(!box.isConnected)release();else queue()});mutation.observe(document.body,{childList:true,subtree:true});
  const resize=new ResizeObserver(queue);resize.observe(pop);resize.observe(trigger);
  window.addEventListener('resize',queue,{signal});window.addEventListener('scroll',queue,{capture:true,passive:true,signal});vv?.addEventListener('resize',queue,{signal});vv?.addEventListener('scroll',queue,{signal});
  document.addEventListener('pointerdown',e=>{if(!box.contains(e.target))box.open=false},{signal});document.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();box.open=false;trigger.focus()}},{signal});
  release=()=>{pop.style.visibility='hidden';controller.abort();mutation.disconnect();resize.disconnect();if(frame)cancelAnimationFrame(frame);frame=0;release=()=>{}};
  place();pop.style.visibility='visible';
 });
}
