'use strict';
// QR Model 2 byte mode, error correction L, fixed mask 0; local-only encoding.
(function(root){
const variants=[[10,[2,86,68,2,87,69],[6,28,50]],[20,[3,135,107,5,136,108],[6,34,62,90]],[30,[5,145,115,10,146,116],[6,26,52,78,104,130]],[40,[19,148,118,6,149,119],[6,30,58,86,114,142,170]]];
function mul(a,b){let z=0;while(b){if(b&1)z^=a;b>>=1;a<<=1;if(a&256)a^=285}return z}
function ecc(data,n){let g=[1],r=1;for(let i=0;i<n;i++){let q=new Array(g.length+1).fill(0);g.forEach((x,k)=>{q[k]^=x;q[k+1]^=mul(x,r)});g=q;r=mul(r,2)}let out=[...data,...new Array(n).fill(0)];for(let i=0;i<data.length;i++){let x=out[i];for(let k=0;k<g.length;k++)out[i+k]^=mul(g[k],x)}return out.slice(-n)}
function matrix(text){
const bytes=Array.from(new TextEncoder().encode(text));const choice=variants.find(([,b])=>{let n=0;for(let i=0;i<b.length;i+=3)n+=b[i]*b[i+2];return bytes.length+3<=n});if(!choice)throw Error('رابط طويل جدًا لإنشاء QR');
const [v,groups,align]=choice;let blocks=[],capacity=0;for(let i=0;i<groups.length;i+=3)for(let k=0;k<groups[i];k++){blocks.push([groups[i+1],groups[i+2]]);capacity+=groups[i+2]}
let bits=[];function add(x,n){for(let i=n-1;i>=0;i--)bits.push((x>>>i)&1)}add(4,4);add(bytes.length,16);bytes.forEach(x=>add(x,8));add(0,Math.min(4,capacity*8-bits.length));while(bits.length%8)bits.push(0);let data=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((a,b)=>a*2+b,0));for(let i=0;data.length<capacity;i++)data.push(i%2?17:236);
let offset=0,ds=[],es=[];for(const [total,count] of blocks){let d=data.slice(offset,offset+count);offset+=count;ds.push(d);es.push(ecc(d,total-count))}let code=[];for(const arr of [ds,es])for(let i=0;i<Math.max(...arr.map(x=>x.length));i++)for(const x of arr)if(i<x.length)code.push(x[i]);
let n=v*4+17,m=Array.from({length:n},()=>Array(n).fill(null));function set(y,x,b){if(y>=0&&x>=0&&y<n&&x<n)m[y][x]=Number(b)}
for(const [y,x] of [[0,0],[0,n-7],[n-7,0]])for(let a=-1;a<=7;a++)for(let b=-1;b<=7;b++)set(y+a,x+b,a>=0&&a<7&&b>=0&&b<7&&(a===0||a===6||b===0||b===6||(a>=2&&a<=4&&b>=2&&b<=4)));
for(const y of align)for(const x of align){if(m[y][x]!==null)continue;for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++)set(y+a,x+b,Math.max(Math.abs(a),Math.abs(b))!==1)}
for(let i=8;i<n-8;i++){if(m[6][i]===null)set(6,i,i%2===0);if(m[i][6]===null)set(i,6,i%2===0)}
function bch(x,p,k){let z=x<<k;for(let i=31-Math.clz32(z);i>=k;i--)if((z>>>i)&1)z^=p<<(i-k);return (x<<k)|z}
const f=bch(8,0x537,10)^0x5412;for(let i=0;i<15;i++){let bit=(f>>>i)&1;set(i<6?i:i<8?i+1:n-15+i,8,bit);set(8,i<8?n-i-1:i===8?7:14-i,bit)}set(n-8,8,1);
const vb=bch(v,0x1f25,12);for(let i=0;i<18;i++){let bit=(vb>>>i)&1;set(Math.floor(i/3),i%3+n-11,bit);set(i%3+n-11,Math.floor(i/3),bit)}
let pos=0,up=true;for(let x=n-1;x>0;x-=2){if(x===6)x--;for(let k=0;k<n;k++){let y=up?n-1-k:k;for(let dx=0;dx<2;dx++){let xx=x-dx;if(m[y][xx]!==null)continue;let b=pos<code.length*8?(code[pos>>3]>>>(7-pos%8))&1:0;pos++;m[y][xx]=b^((y+xx)%2===0?1:0)}}up=!up}return m
}
function draw(canvas,text){const m=matrix(text),n=m.length+8,scale=Math.max(3,Math.floor(320/n));canvas.width=canvas.height=n*scale;const c=canvas.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);c.fillStyle='#000';m.forEach((row,y)=>row.forEach((b,x)=>{if(b)c.fillRect((x+4)*scale,(y+4)*scale,scale,scale)}));return m}
const api={matrix,draw};if(typeof module==='object'&&module.exports)module.exports=api;else root.haniQr=api
})(typeof window==='object'?window:globalThis);
