/* One readiness gate for the approved school typeface. No placeholder interface. */
(() => {
  const body=document.body;
  if (!body || body.dataset.haniFont !== 'pending') return;
  const approved='Noto Naskh Arabic', sample='منظومتي المدرسية ١٢٣';
  let timer;
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('font timeout')),15000);});
  const ready=async()=>{
    if(!document.fonts?.load) throw new Error('font API unavailable');
    const weights=['400','700'];
    const faces=await Promise.all(weights.map(w=>document.fonts.load(w+' 16px "'+approved+'"',sample)));
    if(!faces.every((list,i)=>list.some(face=>face.family.replace(/["']/g,'')===approved && face.weight===weights[i] && face.status==='loaded'))) throw new Error('approved face unavailable');
  };
  Promise.race([ready(),deadline]).then(()=>{
    clearTimeout(timer);body.dataset.haniFont='ready';
  },()=>{
    clearTimeout(timer);body.dataset.haniFont='failed';
    const error=document.createElement('div');error.id='hani-font-error';error.setAttribute('role','alert');
    const message=document.createElement('p');message.textContent='تعذر تحميل الخط المدرسي المعتمد. أعد المحاولة.';
    const retry=document.createElement('button');retry.type='button';retry.textContent='إعادة التحميل';retry.onclick=()=>location.reload();
    error.append(message,retry);body.append(error);
  });
})();
