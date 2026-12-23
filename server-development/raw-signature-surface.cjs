'use strict';
// Hosted-only compatibility: legacy supervisor/demo paths and raw letter clear
// use the same responsive capture as central manager/teacher/parent signing.
// The original V5 source file and local-only demo semantics remain unchanged.
const replacements=[
  [
    "let c=q('#ppad16'),x=c.getContext('2d'),ink=false,down=false;x.strokeStyle='#0047b3';x.lineWidth=4;x.lineCap='round';let pos=e=>{let r=c.getBoundingClientRect();return [(e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height]};c.onpointerdown=e=>{down=true;c.setPointerCapture(e.pointerId);x.beginPath();x.moveTo(...pos(e))};c.onpointermove=e=>{if(down){x.lineTo(...pos(e));x.stroke();ink=true}};c.onpointerup=c.onpointercancel=()=>down=false;q('#pclear16').onclick=()=>{x.clearRect(0,0,c.width,c.height);ink=false};",
    "let c=q('#ppad16'),inkPad16=SchoolInk496.pad(c);q('#pclear16').onclick=()=>inkPad16.clear();"
  ],
  [
    "if(!ink||!q('#pname16')",
    "if(!inkPad16.vector().strokes.some(s=>s.points.length>1)||!q('#pname16')"
  ],
  [
    "image:c.toDataURL(),demo:true",
    "image:inkPad16.image(),demo:true"
  ],
  [
    "let c=q('#vp17'),x=c.getContext('2d'),ink=false,down=false;x.strokeStyle='#0047b3';x.lineWidth=4;x.lineCap='round';let pos=e=>{let r=c.getBoundingClientRect();return [(e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height]};c.onpointerdown=e=>{down=true;c.setPointerCapture(e.pointerId);x.beginPath();x.moveTo(...pos(e))};c.onpointermove=e=>{if(down){x.lineTo(...pos(e));x.stroke();ink=true}};c.onpointerup=c.onpointercancel=()=>down=false;q('#vc17').onclick=()=>{x.clearRect(0,0,c.width,c.height);ink=false};",
    "let c=q('#vp17'),inkPad17=SchoolInk496.pad(c);q('#vc17').onclick=()=>inkPad17.clear();"
  ],
  [
    "if(!n||!ink||!q('#va17')",
    "if(!n||!inkPad17.vector().strokes.some(s=>s.points.length>1)||!q('#va17')"
  ],
  [
    "name:n,image:c.toDataURL(),at:",
    "name:n,image:inkPad17.image(),at:"
  ],
  [
    "SchoolInk496.pad(c,draft?.signature||null,v=>{if(v)draft.signature=v;else delete draft.signature})",
    "c.haniInkPad2026=SchoolInk496.pad(c,draft?.signature||null,v=>{if(v)draft.signature=v;else delete draft.signature})"
  ],
  [
    "case 'clearSig':draft.signature='';$('#sig').getContext('2d').clearRect(0,0,$('#sig').width,$('#sig').height);break;",
    "case 'clearSig':draft.signature='';if($('#sig').haniInkPad2026)$('#sig').haniInkPad2026.clear();else $('#sig').getContext('2d').clearRect(0,0,$('#sig').width,$('#sig').height);break;"
  ]
,
["<label>توقيع المدير (اختياري)<canvas id=\"sig\" class=\"signature\"></canvas></label>","<div class=\"hani-raw-signature-field\"><span>توقيع المدير (اختياري)</span><canvas id=\"sig\" class=\"signature\"></canvas></div>"]
];
function apply(html){for(const [before,after] of replacements){if(html.split(before).length!==2)throw Error('Hosted legacy signature anchor changed');html=html.replace(before,()=>after)}return html}
module.exports={apply};
