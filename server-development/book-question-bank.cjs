'use strict';
// Local, deterministic original exercises. Verified PDF metadata is the provenance
// boundary; the authenticated teacher reviews page map/outcomes. Never stores page text
// or copies textbook exercise wording. No network or model API, no official assertions.
const crypto=require('node:crypto');
const M=require('./teacher-assessment-model.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const sha=x=>crypto.createHash('sha256').update(typeof x==='string'?x:JSON.stringify(x)).digest('hex');
const text=(x,n)=>typeof x==='string'&&x.trim()&&x.length<=n&&!/[\p{Cc}\p{Cf}]/u.test(x)?x.trim():null;
const key=x=>String(x||'').normalize('NFKC').replace(/[\p{M}\p{Cf}\u0640]/gu,'').trim().replace(/^ال/,'');
const only=(x,fields)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>fields.includes(k));
const types={mathMoney:'عدّ النقود',mathClock:'قراءة الوقت بالساعات الكاملة',arabicInitialPicture:'اختيار صورة للحرف المستهدف',arabicVisit:'فهم المقروء – آداب الزيارة',scienceDayNight:'الليل والنهار ودوران الأرض',scienceWeatherReview:'الطقس من حولنا – صور ومفاهيم',mathCount:'عدّ الأشياء المصورة',sciencePlantParts:'تمييز أجزاء النبات والبذرة',scienceHabitat:'الحيوانات وبيئاتها',mathAdd:'الجمع',mathSub:'الطرح',mathMul:'الضرب',mathDiv:'القسمة',mathCompare:'مقارنة الأعداد',scienceMatter:'حالات المادة',sciencePlant:'أجزاء النبات ووظائفها',scienceHabit:'حاجات الكائنات الحية',scienceWeather:'حالات الطقس',arabicLetter:'تمييز الحرف',arabicPicture:'مطابقة الصورة بالكلمة والحرف الأول',arabicRead:'فهم جملة قصيرة'};
const subjects={mathMoney:'رياضيات',mathClock:'رياضيات',arabicInitialPicture:'لغتي',arabicVisit:'لغتي',scienceDayNight:'علوم',scienceWeatherReview:'علوم',mathCount:'رياضيات',sciencePlantParts:'علوم',scienceHabitat:'علوم',mathAdd:'رياضيات',mathSub:'رياضيات',mathMul:'رياضيات',mathDiv:'رياضيات',mathCompare:'رياضيات',scienceMatter:'علوم',sciencePlant:'علوم',scienceHabit:'علوم',scienceWeather:'علوم',arabicLetter:'لغتي',arabicPicture:'لغتي',arabicRead:'لغتي'};
const vocab=['باب','بيت','بطة','قلم','كتاب','كرسي','شمس','قمر','نجم','حصان','قطار','مدرسة','ولد','وردة','نخلة','نهر','بحر','جبل','توت','تفاح','تمر','لبن','أسد','سفينة','سمك','جمل','مطر','ثلج','رمان','صقر','طير','دجاج','خروف','زهر','عيد','غيم','فيل','يد','يوم','لسان','لعب','سلة','دلو','دفتر','سحاب','ذرة','جرس','حوت','بستان','صندوق','مفتاح','طاولة','نافذة','مركب','خيمة'];
const ar=n=>String(n).replace(/\d/g,i=>'٠١٢٣٤٥٦٧٨٩'[Number(i)]);
const objective=(row,n,kind,prompt,answer,options)=>({id:row.id+'I'+(n+1),type:kind,prompt,answer,rubric:'الإجابة المعيارية: '+(typeof answer==='boolean'?(answer?'صح':'خطأ'):answer),difficulty:'medium',estimatedMinutes:1,reference:row.reference,...(options?{options}: {})});
// Matching is optional and separate from the existing automatic blueprint.
// Generate only on reviewed outcomes for which reliable one-to-one examples
// can be constructed without guessing a missing lesson or copying exercises.
function matchingOriginal(row,grade){
 const blocks=[];
 for(const difficulty of ['easy','medium'])for(let variant=0;variant<3;variant++){
  let pairs=[];
  if(['mathMoney','mathClock','mathAdd','mathSub','mathMul','mathDiv','mathCompare'].includes(row.kind)){
   for(let j=0;j<4;j++){
    const k=variant*4+j+1,step=difficulty==='easy'?1:2;
    if(row.kind==='mathMoney'){const a=[1,2,5,10][j],b=[1,2,5,10,50][variant+(difficulty==='medium'?1:0)];pairs.push([ar(a)+' + '+ar(b)+(difficulty==='medium'?' + ١':'')+' ريالًا',ar(a+b+(difficulty==='medium'?1:0))+' ريالًا']);}
    else if(row.kind==='mathClock'){const hour=(k-1)%12+1,h=difficulty==='easy'?hour:(hour%12)+1;pairs.push([difficulty==='easy'?'الساعة '+ar(hour)+' تمامًا':'بعد ساعة من '+ar(hour)+':٠٠',ar(h)+':٠٠']);}
    else if(row.kind==='mathAdd'){const sum=grade===1?3+j+(difficulty==='medium'?3:0):k+step+step+j;const a=grade===1?1+variant%Math.min(3,sum-1):k+step,b=sum-a;pairs.push([ar(a)+' + '+ar(b),ar(sum)]);}
    else if(row.kind==='mathSub'){const result=grade===1?1+j+(difficulty==='medium'?2:0):k+step;const b=grade===1?1+variant:step+j,a=result+b;pairs.push([ar(a)+' − '+ar(b),ar(result)]);}
    else if(row.kind==='mathMul'){const a=k+step,b=step+1;pairs.push([ar(a)+' × '+ar(b),ar(a*b)]);}
    else if(row.kind==='mathDiv'){const a=k+step,b=step+1;pairs.push([ar(a*b)+' ÷ '+ar(b),ar(a)]);}
    else if(row.kind==='mathCompare'){const a=k+step,b=a+step;pairs.push(['الأكبر بين '+ar(a)+' و'+ar(b),ar(b)]);}
   }
  }else{
   const options={
    sciencePlant:[['الجذر','يثبت النبات في التربة'],['الساق','ينقل الماء داخل النبات'],['الورقة','تصنع الغذاء'],['البذرة','ينمو منها نبات جديد']],
    sciencePlantParts:[['الجذر','يثبت النبات في التربة'],['الساق','يسند الأوراق'],['الورقة','تصنع الغذاء'],['البذرة','تنمو لتكوّن نباتًا جديدًا']],
    scienceMatter:[['الصلبة','لها شكل ثابت'],['السائلة','تأخذ شكل الوعاء'],['الغازية','تنتشر في الحيز المتاح']],
    scienceHabitat:[['الجمل','بيئة صحراوية'],['السمكة','بيئة مائية'],['الدب القطبي','بيئة قطبية باردة']],
    scienceWeather:[['الرياح','هواء يتحرك'],['المطر','قطرات ماء تهطل'],['الثلج','بلورات جليد تهطل'],['الغيم','قطرات ماء في الجو']],
    scienceWeatherReview:[['الرياح','هواء يتحرك'],['المطر','قطرات ماء تهطل'],['الثلج','بلورات جليد تهطل'],['الغيم','قطرات ماء في الجو']],
    scienceDayNight:[['النهار','وقت ظهور الشمس في منطقتنا'],['الليل','وقت غياب الشمس عن منطقتنا'],['دوران الأرض حول نفسها','سبب تعاقب الليل والنهار']]
   }[row.kind];
   // A genuine concept set must not masquerade as six distinct banks.
   // One reviewed concept set is offered; additional forms need more reviewed items.
   if(options&&variant===0&&difficulty==='easy')pairs=options;
  }
  if(pairs.length<2||new Set(pairs.map(x=>x[0])).size!==pairs.length||new Set(pairs.map(x=>x[1])).size!==pairs.length)continue;
  blocks.push({id:row.id+'M'+difficulty+variant,type:'matching',prompt:'صِل كل عنصر بما يناسبه.',answer:Object.fromEntries(pairs),rubric:'درجة متساوية لكل زوج مطابق',difficulty,estimatedMinutes:3,reference:row.reference});
 }
 return blocks;
}
// Monthly-only exercises from the same reviewed outcome template. The final,
// diagnostic and remediation policies do not select these new item types.
function monthlyExtras(row,grade){
 const facts={
  scienceWeather:[['........ هو الهواء المتحرك.','الرياح'],['تهطل قطرات ........ من الغيوم.','المطر'],['عندما تتجمد قطرات الماء قد تهطل على هيئة ........','ثلج']],
  scienceWeatherReview:[['........ هو الهواء المتحرك.','الرياح'],['تهطل قطرات ........ من الغيوم.','المطر'],['عندما تتجمد قطرات الماء قد تهطل على هيئة ........','ثلج']],
  scienceDayNight:[['........ هو الوقت الذي تواجه فيه منطقتنا الشمس.','النهار'],['تدور ........ حول نفسها فيتعاقب الليل والنهار.','الأرض'],['حين لا تواجه منطقتنا الشمس يكون ........','الليل']],
  sciencePlant:[['........ يثبت النبات في التربة.','الجذر'],['ينقل ........ الماء داخل النبات.','الساق'],['تصنع الغذاء في النبات ........','الورقة']],
  sciencePlantParts:[['........ يثبت النبات في التربة.','الجذر'],['ينقل ........ الماء داخل النبات.','الساق'],['تصنع الغذاء في النبات ........','الورقة']],
  scienceMatter:[['........ له شكل ثابت.','الجسم الصلب'],['يأخذ ........ شكل الوعاء الذي يوجد فيه.','السائل'],['ينتشر في الحيز المتاح ........','الغاز']],
  scienceHabit:[['........ يساعد الكائن الحي على ترطيب جسمه.','الماء'],['يحصل الكائن الحي على الطاقة من ........ للنمو.','الغذاء'],['يوفر الحماية للكائن الحي ........','المأوى']],
  scienceHabitat:[['........ حيوان يناسب العيش في الصحراء.','الجمل'],['تعيش ........ في الماء.','السمكة'],['حيوان يعيش قرب البركة هو ........','البطة']]
 };
 const enumerations={
  scienceWeather:[['اذكر نوعين من الهطول.',['المطر','الثلج']],['اذكر حالتين يمكن وصف الطقس بهما.',['مشمس','ممطر']]],
  scienceWeatherReview:[['اذكر نوعين من الهطول.',['المطر','الثلج']],['اذكر حالتين يمكن وصف الطقس بهما.',['مشمس','ممطر']]],
  sciencePlant:[['اذكر وظيفتين للجذر في النبات.',['تثبيت النبات','امتصاص الماء']],['اذكر جزأين من النبات.',['الجذر','الساق']]],
  sciencePlantParts:[['اذكر جزأين من النبات.',['الجذر','الساق']],['اذكر جزأين آخرين من النبات غير الجذر والساق.',['الورقة','البذرة']]],
  scienceMatter:[['اذكر مثالين لمواد صلبة.',['الحجر','الخشب']],['اذكر مثالين لمواد سائلة.',['الماء','العصير']]],
  scienceHabit:[['اذكر حاجتين أساسيتين للكائنات الحية.',['الغذاء','الماء']],['اذكر حاجتين غير الغذاء والماء.',['الهواء','المأوى']]],
  scienceHabitat:[['اذكر مثالين لحيوانين وبيئتيهما.',['الجمل في الصحراء','السمكة في الماء']]]
 };
 const f=[...(facts[row.kind]||[])],r=[...(enumerations[row.kind]||[])];
 if(['mathAdd','mathSub','mathMul','mathDiv','mathCompare'].includes(row.kind)){
  const b=grade<=2?2:4;for(let j=1;j<=6;j++){const a=b+j,op=row.kind==='mathAdd'?'+':row.kind==='mathSub'?'−':row.kind==='mathMul'?'×':'÷';
   const result=row.kind==='mathAdd'?a+b:row.kind==='mathSub'?a-b:row.kind==='mathMul'?a*b:row.kind==='mathDiv'?a:null;
   if(row.kind==='mathCompare')f.push(['العدد الأكبر بين '+ar(a)+' و '+ar(a+b)+' هو ........',ar(a+b)]);
   else{const lhs=row.kind==='mathDiv'?a*b:a;f.push([j%2===0?'........ '+op+' '+ar(b)+' = '+ar(result):ar(lhs)+' '+op+' '+ar(b)+' = ........',ar(j%2===0?lhs:result)]);}
   if(row.kind==='mathAdd')r.push(['اذكر عددين متتاليين مجموعهما '+ar(2*a+1)+'.',[ar(a),ar(a+1)]]);
   if(row.kind==='mathCompare')r.push(['اذكر عددين صحيحين بين '+ar(a)+' و '+ar(a+3)+'.',[ar(a+1),ar(a+2)]]);
  }
 }
 const filled=f.map(([prompt,answer],j)=>({...objective(row,300+j,'fill-blank',prompt,answer),difficulty:j%2?'medium':'easy'}));
 const recall=r.map(([prompt,answer],j)=>({id:row.id+'R'+j,type:'short-answer',prompt,answer,rubric:'درجة متساوية لكل إجابة صحيحة، وتقبل الأمثلة الصحيحة المكافئة عند انطباق السؤال.',difficulty:j%2?'medium':'easy',estimatedMinutes:2,reference:row.reference}));
 return [...filled,...recall];
}
function original(row,grade,continuous){
 const n=24,items=[],base=Number.parseInt(sha(grade+'|'+row.id+'|'+row.reference).slice(0,6),16)%13;
 const build=(i,q,a,opts)=>objective(row,i,'multiple-choice',q,a,opts);
 const context=['في نشاط جديد','في تدريب مستقل','في مسألة تطبيقية','في موقف يومي جديد'];
 const math=row.kind.startsWith('math');
 if(row.kind==='mathMoney'){
  const sets=[[5,10],[10,10,5],[50,10],[5,2,1],[10,5,5],[50,10,5],[10,2,2],[5,5,2],[50,10,10],[10,5,2],[50,2,1],[50,50]];
  sets.forEach((v,i)=>{const answer=v.reduce((a,b)=>a+b,0),a=ar(answer),opts=[a,ar(answer+1),ar(answer+5)];if(i%2===0)items.push({...build(i,'كم قيمة النقود التعليمية الموضحة بالريال؟',a,i%3?[opts[1],opts[2],a]:opts),visual:{kind:'money',values:v}});else{const correct=i%4===1;items.push(objective(row,i,'true-false','مجموع '+v.map(ar).join(' + ')+' ريالًا يساوي '+ar(correct?answer:answer+1)+' ريالًا.',correct));}});
  const examples=[[10,5],[20,10],[50,5],[5,5]];
  examples.forEach(([a,b],i)=>{const sum=a+b;items.push(build(30+i,'مع ناصر مبلغ قدره '+ar(a)+' ريالًا، وأضيف إليه '+ar(b)+' ريالًا. كم ريالًا أصبح معه؟',ar(sum),[ar(sum+1),ar(sum),ar(sum-2)]));});
 }else if(row.kind==='mathClock'){
  for(let i=0;i<12;i++){const hour=1+(i+base)%12,a=ar(hour),opts=[a,ar(hour===12?1:hour+1),ar(hour===1?12:hour-1)];if(i%2===0)items.push({...build(i,'كم الساعة في الصورة؟',a,i%3?[opts[1],a,opts[2]]:opts),visual:{kind:'clock',hour}});else{const correct=i%4===1,shown=correct?(hour===12?1:hour+1):hour;items.push(objective(row,i,'true-false','بدأت الحصة الساعة '+ar(hour)+'. بعد ساعة تصبح الساعة '+ar(shown)+'.',correct));}}
 }else if(row.kind==='mathCount'){
  for(let i=0;i<24;i++){const count=1+(i+base)%(grade===1?12:20),fruit=i<12?'apple':'orange',name=fruit==='apple'?'التفاحات':'البرتقالات',visual={kind:'count',groups:[count],fruit};const a=ar(count),choices=[a,ar(count+1),ar(count+2)];if(i%2===0)items.push({...build(i,'عدّ '+name+' في الرسم. كم عددها؟',a,i%3===0?[choices[1],a,choices[2]]:choices),visual});else{const correct=i%4===1;items.push({...objective(row,i,'true-false','عدد '+name+' في الرسم '+ar(correct?count:count+1)+'.',correct),visual});}}
 }else if(math){
  for(let i=0;i<n;i++){const k=(i+base)%24;let a=2+Math.floor(k/6),b=1+k%6;if(grade<=2){a=1+Math.floor(k/6);b=1+k%6;}let result,q;
   if(row.kind==='mathAdd'){result=a+b;q='في صندوق '+ar(a)+' كرات، وأضيفت '+ar(b)+' كرات. كم كرة الآن؟';}
   if(row.kind==='mathSub'){a+=b;result=a-b;q='مع سارة '+ar(a)+' بطاقات، أعطت منها '+ar(b)+'. كم بطاقة بقيت؟';}
   if(row.kind==='mathMul'){result=a*b;q='لدى صف '+ar(a)+' مجموعات، في كل مجموعة '+ar(b)+' أقلام. كم قلمًا؟';}
   if(row.kind==='mathDiv'){result=a;q='وزعت '+ar(a*b)+' بطاقات بالتساوي على '+ar(b)+' طلاب. كم بطاقة لكل طالب؟';}
   if(row.kind==='mathCompare'){const c=a+b;result=c;q='أي العددين أكبر: '+ar(a)+' أم '+ar(c)+'؟';}
   const answer=ar(result),opts=[answer,ar(result===0?1:result-1),ar(result+2)];if(grade<=2&&row.kind==='mathAdd'&&i%4<2){const fruit=i%2?'apple':'orange',name=fruit==='apple'?'التفاحات':'البرتقالات',visual={kind:'count',groups:[a,b],fruit};if(i%2===0)items.push({...build(i,'عدّ '+name+' في المجموعتين. كم عددها معًا؟',answer,i%3===0?[opts[1],answer,opts[2]]:[answer,opts[2],opts[1]]),visual});else {const correct=i%4===1,shown=correct?result:result+1;items.push({...objective(row,i,'true-false','عدد '+name+' في المجموعتين معًا '+ar(shown)+'.',correct),visual});}}else if(grade<=2&&row.kind==='mathSub'&&i%4<2){const fruit=i%2?'apple':'orange',name=fruit==='apple'?'التفاحات':'البرتقالات',visual={kind:'subtract',total:a,removed:b,fruit};if(i%2===0)items.push({...build(i,'عدّ '+name+' غير المشطوبة. كم بقي منها؟',answer,i%3===0?[opts[1],answer,opts[2]]:[answer,opts[2],opts[1]]),visual});else{const correct=i%4===1,shown=correct?result:result+1;items.push({...objective(row,i,'true-false','عدد '+name+' غير المشطوبة '+ar(shown)+'.',correct),visual});}}else if(i%2===0)items.push(build(i,context[i%4]+' '+q,answer,i%3===0?[opts[1],answer,opts[2]]:[answer,opts[2],opts[1]]));else {const correct=i%4===1,shown=correct?result:result+1;items.push(objective(row,i,'true-false',context[i%4]+' '+q+' الإجابة المقترحة: '+ar(shown)+'.',correct));}
  }
 }else if(row.kind==='scienceDayNight'){
  items.push({...build(0,'هل يوافق المكان المشار إليه في الشكل النهار أم الليل؟','النهار',['الليل','النهار']),visual:{kind:'dayNight',target:'lit'}});
  items.push({...build(1,'حدد الوقت في الجزء الذي يشير إليه السهم.','الليل',['النهار','الليل']),visual:{kind:'dayNight',target:'dark'}});
  items.push(build(2,'ما سبب تعاقب الليل والنهار؟','دوران الأرض حول نفسها',['دوران الأرض حول نفسها','حركة الغيوم','نزول المطر']));
  items.push(objective(row,3,'true-false','عندما لا يواجه جزء من الأرض الشمس يكون فيه ليل.',true));
  items.push(objective(row,4,'true-false','تتوقف الأرض عن الدوران وقت الليل.',false));
  items.push(build(5,'متى يكون جانب الأرض نهارًا؟','عندما يواجه الشمس',['عندما يواجه الشمس','عندما يكون بعيدًا عن الضوء','عندما يختفي الهواء']));
 }else if(row.kind==='scienceWeatherReview'){
  items.push({...build(0,'صف حالة الطقس في الصورة.','ممطر',['ممطر','مثلج','مشمس']),visual:{kind:'weather',target:'rain'}});
  items.push({...build(1,'ما حالة الطقس التي تراها؟','مثلج',['غائم','مثلج','عاصف']),visual:{kind:'weather',target:'snow'}});
  items.push(build(2,'ما الذي تقيسه درجة الحرارة؟','سخونة الشيء أو برودته',['لون الشيء','سخونة الشيء أو برودته','طول الشيء']));
  items.push(objective(row,3,'true-false','الرياح هواء متحرك.',true));
  items.push(objective(row,4,'true-false','لا فائدة للمظلة عند هطول المطر.',false));
  items.push({...build(5,'ما حالة الطقس الظاهرة؟','عاصف',['مشمس','عاصف','مثلج']),visual:{kind:'weather',target:'wind'}});
 }else if(row.kind==='scienceWeather'){
 const facts=[['sun','مشمس'],['rain','ممطر'],['snow','مثلج'],['wind','عاصف'],['cloud','غائم']];
 for(let i=0;i<facts.length*2;i++){const f=facts[(Math.floor(i/2)+base)%facts.length],answer=f[1],visual={kind:'weather',target:f[0]},choices=[answer,...facts.map(x=>x[1]).filter(x=>x!==answer)].slice(0,3);if(i%2===0)items.push({...build(i,'ما حالة الطقس التي يوضحها الرسم؟',answer,i%3===0?[choices[1],answer,choices[2]]:choices),visual});else{const correct=i%4===1,shown=correct?answer:choices[1];items.push({...objective(row,i,'true-false','حالة الطقس في الرسم: '+shown+'.',correct),visual});}}
 }else if(row.kind==='scienceHabitat'){
 const animals=[
  ['camel','الجمل','الصحراء',['الصحراء','أعماق البحر','محيط متجمد'],'أي صورة لحيوان يناسب بيئة الصحراء؟'],
  ['fish','السمكة','داخل الماء',['داخل الماء','على أرض جافة','فوق شجرة'],'أي صورة لحيوان يعيش داخل الماء ويتنفس بالخياشيم؟'],
  ['duck','البطة','قرب البركة',['قرب البركة','في أعماق البحر دائمًا','في صحراء جافة بعيدًا عن الماء'],'أي صورة لطائر ذي منقار وريش يعيش قرب الماء؟']
 ];
 for(let i=0;i<9;i++){const k=(Math.floor(i/3)+base)%3,[target,name,habitat,choices,q]=animals[k],visual={kind:'object',target};if(i%3===0)items.push({...build(i,'أين يعيش الحيوان في الصورة عادةً؟',habitat,choices),visual});else if(i%3===1){const rotation=(2*k+1)%3,ordered=animals.slice(rotation).concat(animals.slice(0,rotation)),correct=ar(ordered.findIndex(x=>x[0]===target)+1);items.push({...build(i,q,correct,['١','٢','٣']),visual:{kind:'objectChoices',targets:ordered.map(x=>x[0])}});}else items.push(build(i,'اختر البيئة المناسبة للحيوان: '+name+'.',habitat,choices));}
 }else if(row.kind==='sciencePlantParts'){
 const parts=[['root','الجذر'],['stem','الساق'],['leaf','الورقة'],['seed','البذرة']];
 for(let i=0;i<8;i++){const [target,answer]=parts[(Math.floor(i/2)+base)%4],visual={kind:'plant',target},choices=[answer,...parts.map(p=>p[1]).filter(x=>x!==answer)];if(i%2===0)items.push({...build(i,'ما اسم الجزء الذي يشير إليه السهم؟',answer,i%4?[choices[1],answer,choices[2],choices[3]]:choices),visual});else if(i%4===1)items.push(objective(row,i,'true-false',''+answer+' جزء من النبات.',true));else items.push({...objective(row,i,'true-false','يشير السهم إلى '+choices[1]+'.',false),visual});}
 }else if(row.kind==='scienceMatter'||row.kind==='sciencePlant'||row.kind==='scienceHabit'){
  const facts={scienceMatter:[['ثلج','صلبة'],['قطرة ماء','سائلة'],['بخار الماء','غازية'],['حجر','صلبة'],['عصير','سائلة'],['الهواء','غازية'],['قطعة خشب','صلبة'],['زيت','سائلة']],sciencePlant:[['امتصاص الماء من التربة','الجذر'],['نقل الماء إلى الأوراق','الساق'],['صنع الغذاء باستخدام الضوء','الورقة'],['تثبيت النبات في التربة','الجذر'],['دعم الأوراق','الساق'],['القيام بالبناء الضوئي','الورقة']],scienceHabit:[['ترطيب الجسم','الماء'],['التنفس','الهواء'],['الحصول على الطاقة للنمو','الغذاء'],['الحماية في مكان مناسب','المأوى']]}[row.kind];const options=[...new Set(facts.map(x=>x[1]))];
  for(let i=0;i<facts.length*2;i++){const f=facts[(Math.floor(i/2)+base)%facts.length],answer=f[1],choices=[answer,...options.filter(x=>x!==answer)].slice(0,3),q=row.kind==='scienceMatter'?'ما حالة '+f[0]+'؟':row.kind==='sciencePlant'?'أي جزء من النبات يقوم بوظيفة '+f[0]+'؟':'ما الحاجة الأساسية التي يناسبها '+f[0]+'؟';if(i%2===0)items.push(build(i,context[i%4]+' '+q,answer,i%3===0?[choices[1],answer,choices[2]]:choices));else {const correct=i%4===1,shown=correct?answer:choices[1];items.push(objective(row,i,'true-false',context[i%4]+' '+q+' الإجابة المقترحة: '+shown+'.',correct));}}
 }else if(row.kind==='arabicInitialPicture'){
  const all=[['كتاب','book','ك'],['قلم','pencil','ق'],['باب','door','ب'],['عين','eye','ع'],['تفاحة','apple','ت'],['برتقالة','orange','ب'],['شمس','sun','ش']],letter=text(row.param,2),targets=all.filter(x=>x[2]===letter),others=all.filter(x=>x[2]!==letter);
  if(!letter||!targets.length||others.length<2)fail(409,'اختر حرفًا له صورة أصلية مناسبة ومراجَع في الدرس.');
  for(const [n,[word,target]] of targets.entries()){const distractors=others.slice(n,n+2);const image={kind:'object',target};items.push({...build(n*5,'اختر الحرف الأول من اسم الشيء في الصورة.',letter,[letter,...distractors.map(x=>x[2])]),visual:image});items.push({...build(n*5+1,'اختر الكلمة التي تطابق الصورة.',word,[distractors[0][0],word,distractors[1][0]]),visual:image});items.push({...build(n*5+2,'اختر رقم الصورة التي يبدأ اسمها بحرف ('+letter+').','٢',['١','٢','٣']),visual:{kind:'objectChoices',targets:[distractors[0][1],target,distractors[1][1]]}});items.push({...objective(row,n*5+3,'true-false','يبدأ اسم الشيء في الصورة بحرف ('+letter+').',true),visual:image});items.push(objective(row,n*5+4,'true-false','تبدأ كلمة «'+distractors[0][0]+'» بحرف ('+letter+').',false));}
 }else if(row.kind==='arabicVisit'){
  const stories=[['اتصل خالد بصديقه قبل زيارته، واتفقا على موعد مناسب.','ماذا فعل خالد قبل الزيارة؟','اتصل بصديقه',['ذهب دون موعد','رفع صوته']],['سلّمت ليلى على جارتها عند دخول المنزل، ثم جلست في مكان الضيوف.','أين جلست ليلى؟','في مكان الضيوف',['في المطبخ','في الشارع']],['زار أحمد زميله المريض، وتمنى له الشفاء ثم عاد إلى منزله.','لماذا زار أحمد زميله؟','ليطمئن عليه',['ليأخذ كتابه','ليلعب في الحديقة']],['انتظر يوسف إذن صاحب البيت قبل دخوله.','ما التصرف الصحيح الذي فعله يوسف؟','انتظر الإذن',['دخل مباشرة','صرخ أمام الباب']],['استأذنت هند قبل الانصراف من منزل صديقتها.','متى استأذنت هند؟','قبل الانصراف',['بعد الوصول إلى بيتها','في المدرسة']]];
  stories.forEach(([story,q,a,wrong],i)=>{items.push(build(i*2,'اقرأ: '+story+' '+q,a,i%2?[wrong[0],a,wrong[1]]:[a,...wrong]));const correct=i%2===0;items.push(objective(row,i*2+1,'true-false','اقرأ: '+story+' الإجابة عن «'+q+'»: '+(correct?a:wrong[0])+'.',correct));});
  items.push({...build(20,'ماذا يفعل الزائر أمام المكان الموضّح في الصورة؟','يطرق الباب بهدوء وينتظر الإذن',['يطرق الباب بهدوء وينتظر الإذن','يدخل دون إذن','يصرخ بصوت عالٍ']),visual:{kind:'object',target:'door'}});
 }else if(row.kind==='arabicPicture'){
  const names=[['قلم','pencil','ق'],['كتاب','book','ك'],['باب','door','ب'],['عين','eye','ع'],['تفاحة','apple','ت'],['برتقالة','orange','ب'],['شمس','sun','ش']];
  for(let i=0;i<names.length;i++){const [word,target,letter]=names[(i+base)%names.length],wordOthers=names.filter(x=>x[0]!==word).map(x=>x[0]).slice(0,2),letterOthers=[...new Set(names.filter(x=>x[2]!==letter).map(x=>x[2]))].slice(0,2),words=i%2?[wordOthers[0],word,wordOthers[1]]:[word,...wordOthers],letters=i%2?[letterOthers[0],letter,letterOthers[1]]:[letter,...letterOthers],visual={kind:'object',target};
   items.push({...build(i*4,'اختر الكلمة المناسبة للرسم.',word,words),visual});
   items.push({...build(i*4+1,'اختر الحرف الأول من اسم الشيء في الرسم.',letter,letters),visual});
   items.push({...objective(row,i*4+2,'true-false','يبدأ اسم الشيء في الرسم بحرف ('+letter+').',true),visual});
   items.push({...objective(row,i*4+3,'true-false','هذا رسم '+names[(i+base+1)%names.length][0]+'.',false),visual});
   const other=names.filter(x=>x[2]!==letter),chosen=[names[(i+base)%names.length],other[0],other[1]],rotation=i%3,ordered=chosen.slice(rotation).concat(chosen.slice(0,rotation)),correct=ar(ordered.findIndex(x=>x[1]===target)+1);items.push({...build(100+i,'اختر رقم الرسم الذي يبدأ اسمه بحرف ('+letter+').',correct,['١','٢','٣']),visual:{kind:'objectChoices',targets:ordered.map(x=>x[1])}});
  }
 }else if(row.kind==='arabicLetter'){
  const letter=text(row.param,2),withLetter=vocab.filter(w=>w.includes(letter)),without=vocab.filter(w=>!w.includes(letter));
  if(!letter||!/^\p{Script=Arabic}$/u.test(letter)||withLetter.length<2||without.length<2)fail(409,'اختر حرفًا له أمثلة مفيدة من القوالب المتاحة.');
  for(let i=0;i<Math.min(12,withLetter.length*2);i++){const a=withLetter[(Math.floor(i/2)+base)%withLetter.length],b=without[i%without.length],c=without[(i+1)%without.length];if(i%2===0)items.push(build(i,'أي كلمة تحتوي على حرف ('+letter+')؟',a,i%3===0?[b,a,c]:[a,b,c]));else {const yes=i%4===1;items.push(objective(row,i,'true-false','كلمة «'+(yes?a:b)+'» تحتوي على حرف ('+letter+').',yes));}}
 }else if(row.kind==='arabicRead'){
  const stories=[['ذهب سامي إلى المكتبة صباحًا.','أين ذهب سامي؟','المكتبة',['الحديقة','المدرسة']],['زرعت هدى وردة في فناء البيت.','ماذا زرعت هدى؟','وردة',['نخلة','شجرة']],['حمل عمر مظلة عندما هطل المطر.','ماذا حمل عمر؟','مظلة',['حقيبة','كتاب']],['أعاد ناصر القلم إلى زميله.','ماذا أعاد ناصر؟','القلم',['الدفتر','الكتاب']],['جلس الطفل قرب النافذة يقرأ قصة.','ماذا يقرأ الطفل؟','قصة',['رسالة','جدول']],['غسلت ريم التفاحة قبل أكلها.','ماذا غسلت ريم؟','التفاحة',['البرتقالة','الكمثرى']]];
  for(let i=0;i<stories.length*2;i++){const [story,q,a,others]=stories[(Math.floor(i/2)+base)%stories.length];if(i%2===0)items.push(build(i,'اقرأ: '+story+' '+q,a,[a,...others]));else {const yes=i%4===1;items.push(objective(row,i,'true-false','اقرأ: '+story+' الإجابة عن «'+q+'»: '+(yes?a:others[0])+'.',yes));}}
 }else fail(400,'هذا الناتج غير مدعوم بتوليد آمن؛ أدخله يدويًا بعد المراجعة.');
 // A fourth monthly option is derived only from a known, unambiguous
 // distractor domain. The original option set is retained for final modes.
 if(!continuous)for(const item of items){
  if(item.type!=='multiple-choice'||item.options.length!==3||item.visual?.kind==='objectChoices')continue;
  let extra;
  if(row.kind.startsWith('math')&&item.options.every(o=>/^[٠-٩]+$/.test(o))){
   const numeric=Number(item.answer.replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)));
   const candidates=row.kind==='mathClock'?Array.from({length:12},(_,i)=>i+1):[numeric+3,numeric+4,Math.max(0,numeric-2)];
   extra=candidates.map(ar).find(x=>!item.options.includes(x));
  }else{
   const known={
    scienceWeather:['مشمس','ممطر','مثلج','عاصف','غائم'],
    sciencePlant:['الجذر','الساق','الورقة','البذرة'],
    sciencePlantParts:['الجذر','الساق','الورقة','البذرة'],
    scienceHabit:['الماء','الهواء','الغذاء','المأوى']
   }[row.kind];
   if(known&&item.options.every(o=>known.includes(o)))extra=known.find(x=>!item.options.includes(x));
   if(row.kind==='scienceWeatherReview'&&item.visual?.kind==='weather')extra=['مشمس','ممطر','مثلج','عاصف','غائم'].find(x=>!item.options.includes(x));
   if(row.kind==='arabicLetter'&&item.options.every(o=>typeof o==='string'))extra=vocab.find(x=>!x.includes(row.param)&&!item.options.includes(x));
   if(['arabicInitialPicture','arabicPicture'].includes(row.kind)&&item.visual?.kind==='object'){
    if(item.options.every(o=>o.length===1))extra=['ك','ق','ب','ع','ت','ش','م','ن'].find(x=>!item.options.includes(x));
    else extra=['كتاب','قلم','باب','عين','تفاحة','برتقالة','شمس'].find(x=>!item.options.includes(x));
   }
  }
  if(extra)item.monthlyOptions=[...item.options,extra];
 }
 // Difficulty tags are deliberately conservative, based on observable task complexity,
 // not a random label. Older reviewed sources retain their original difficulty.
 for(const item of items){
  const v=item.visual,options=item.options||[];
  if(v?.kind==='subtract')item.difficulty=v.total<=5?'easy':'medium';
  else if(v?.kind==='count')item.difficulty=v.groups.reduce((a,b)=>a+b,0)<=5?'easy':'medium';
  else if(row.kind==='arabicLetter'&&item.type==='multiple-choice')item.difficulty=options.every(w=>w.length<=4)?'easy':'medium';
  else if(row.kind==='arabicPicture'||row.kind==='scienceWeather'||row.kind==='sciencePlantParts'||row.kind==='scienceHabitat'||row.kind==='arabicInitialPicture'||row.kind==='arabicVisit'||row.kind==='scienceDayNight'||row.kind==='mathMoney'||row.kind==='mathClock')item.difficulty=item.type==='multiple-choice'?'easy':'medium';
 }
 if(row.kind==='sciencePlant')for(const item of items.filter((_,i)=>i%2===0)){const part=item.type==='multiple-choice'?item.answer:item.prompt.includes('امتصاص الماء')||item.prompt.includes('تثبيت النبات')?'الجذر':item.prompt.includes('نقل الماء')||item.prompt.includes('دعم الأوراق')?'الساق':'الورقة';item.visual={kind:'plant',target:{الجذر:'root',الساق:'stem',الورقة:'leaf'}[part]};}
 if(continuous){const levels=row.levels;if(!Array.isArray(levels)||levels.length<2||levels.length>6||levels.some(x=>!text(x,120)))fail(400,'أدخل مستويات الأداء الفعلية المراجعة لهذا الناتج.');return (['sciencePlantParts','scienceHabitat'].includes(row.kind)?items:items.slice(0,6)).map((x,i)=>({...x,id:row.id+'P'+(i+1),type:'performance',prompt:'مهمة أداء: '+x.prompt+(x.type==='multiple-choice'&&x.options?' ('+x.options.join(' / ')+')':''),answer:typeof x.answer==='boolean'?(x.answer?'صح':'خطأ'):x.answer,rubric:{levels},options:undefined}));}
 return items.concat(matchingOriginal(row,grade),monthlyExtras(row,grade));
}
function build({book,meta,scope,draft}){
 if(!book||book.status!=='verified'||book.sha256!==draft?.fileSha256||!Array.isArray(draft?.pages)||book.pages!==draft.pages.length||book.bytes!==draft?.bytes||book.grade!==meta.grade||key(book.subject)!==key(meta.subject)||book.academicEdition!==String(scope.academicYear)||book.semester!==Number(scope.semester)||draft.reviewed!==true)fail(409,'راجع مطابقة الكتاب الرسمي والفصل والتكليف وجميع الصفحات أولًا.');
 if(!only(draft,['bookId','fileSha256','bytes','pages','lessons','excludedPages','reviewed','policy','coverage','visualReviewedPages'])||draft.bookId!==book.id)fail(400,'مخطط الكتاب غير صالح.');
 const coverage=draft.coverage||'full';if(!['full','selected-practice'].includes(coverage))fail(400,'نطاق تغطية الكتاب غير صالح.');
 const pages=draft.pages.map((p,i)=>{if(!only(p,['number','characters','textSha256','readable','scanned'])||p.number!==i+1||!Number.isInteger(p.characters)||p.characters<0||p.characters>200000||!/^([a-f0-9]{64})$/.test(p.textSha256)||typeof p.readable!=='boolean'||p.readable!==(p.characters>=12)||p.scanned!==undefined&&(p.scanned!==false||coverage!=='selected-practice'||p.characters!==0||p.readable))fail(400,'يجب تقديم سجل لكل صفحة مرتبة دون إسقاط.');return p;});
 const visualRaw=draft.visualReviewedPages||[];if(!Array.isArray(visualRaw)||visualRaw.length>pages.length)fail(400,'راجع شواهد الفحص البصري.');
 const visuallyReviewed=new Map();for(const v of visualRaw){if(!only(v,['number','imageSha256'])||!Number.isInteger(v.number)||!pages[v.number-1]||pages[v.number-1].scanned===false||visuallyReviewed.has(v.number)||!/^([a-f0-9]{64})$/.test(v.imageSha256||''))fail(400,'شاهد الصفحة البصري غير صالح.');visuallyReviewed.set(v.number,v.imageSha256);}
 const used=new Set(),excluded=draft.excludedPages||[];if(!Array.isArray(excluded)||excluded.length>pages.length)fail(400,'راجع الصفحات المستبعدة.');
 for(const x of excluded){if(!only(x,['number','reason'])||!Number.isInteger(x.number)||!pages[x.number-1]||used.has(x.number)||!text(x.reason,160)||!['غلاف','صفحة بيضاء','فهرس غير تعليمي','حقوق النشر'].includes(x.reason))fail(400,'لا تستبعد صفحة تعليمية أو غير مقروءة دون تصنيف واضح.');used.add(x.number);}
 if(!Array.isArray(draft.lessons)||!draft.lessons.length||draft.lessons.length>80)fail(400,'حدد الدروس والنواتج من المراجعة.');
 const continuous=meta.grade<=2&&key(meta.subject)==='علوم';const outcomes=[];
 const lessons=draft.lessons.map((l,i)=>{if(!only(l,['title','from','to','outcomes'])||!text(l.title,160)||!Number.isInteger(l.from)||!Number.isInteger(l.to)||l.to<l.from||l.from<1||l.to>pages.length||!Array.isArray(l.outcomes)||!l.outcomes.length||l.outcomes.length>8)fail(400,'حدد نطاق كل درس ونتائجه بعد المراجعة.');
  for(let p=l.from;p<=l.to;p++){if(used.has(p)||pages[p-1].scanned===false||!pages[p-1].readable&&!visuallyReviewed.has(p))fail(409,'لا يجوز ترك صفحة تعليمية غير مقروءة أو تكرار نطاقها؛ يلزم نسخة نصية أو مراجعة OCR معتمدة أولًا.');used.add(p);}
  return {id:'L'+(i+1),title:text(l.title,160),page:l.from+'–'+l.to,skills:l.outcomes.map((o,j)=>{if(!only(o,['text','kind','page','criterion','param','levels'])||!text(o.text,240)||!text(o.criterion,240)||!Number.isInteger(o.page)||o.page<l.from||o.page>l.to||subjects[o.kind]!==key(meta.subject))fail(400,'راجع ناتج التعلم ونوعه ومرجعه؛ لا توليد خارج المادة أو النطاق.');
   // On an exact visually reviewed official page, never substitute a general
   // exercise from a different curriculum. Other pages still require teacher review.
   const known=(require('./reviewed-lesson-hints.json')[book.sha256]||[]).find(h=>h.page===o.page);
   if(known&&(!known.allowedKinds.includes(o.kind)||(known.param&&o.param!==known.param)))fail(409,'القالب لا يطابق الدرس المراجع لهذه الطبعة والصف والصفحة؛ اختر القالب المطابق: '+types[known.kind]);
   if(meta.grade<=2&&['mathMul','mathDiv'].includes(o.kind))fail(409,'لا يعتمد قالب ضرب أو قسمة للصف الأول أو الثاني دون مصدر مراجَع خاص.');
   const id='L'+(i+1)+'S'+(j+1),reference='طبعة '+book.academicEdition+'، فصل '+book.semester+'، ص '+o.page,entry={...o,id,reference};outcomes.push({lessonId:'L'+(i+1),skillId:id,page:o.page,kind:o.kind,text:o.text});return {id,text:o.text,criterion:o.criterion,reference,items:original(entry,meta.grade,continuous)};})};
 });
 if(coverage==='full'&&used.size!==pages.length)fail(409,'لا بد من تصنيف جميع صفحات الكتاب ضمن درس أو صفحات غير تعليمية مراجعة.');if(coverage==='selected-practice'&&excluded.length)fail(400,'النطاق الجزئي لا يستبعد صفحات؛ يترك غير المحدد دون مراجعة.');for(const n of visuallyReviewed.keys())if(!used.has(n))fail(400,'شاهد بصري خارج النطاق المراجع.');
 // Prevent treating an entirely scanned or blank book as a reviewed text source.
 if(!pages.some(p=>p.readable)&&!visuallyReviewed.size||!outcomes.length)fail(409,'لا يوجد نص تعليمي مقروء؛ يلزم نسخة نصية معتمدة.');
 const index={version:1,bookId:book.id,bookSha256:book.sha256,academicEdition:book.academicEdition,semester:book.semester,grade:book.grade,subject:book.subject,pages,scannedPages:pages.filter(p=>p.scanned!==false).length,coverage,visualReviewedPages:[...visuallyReviewed].map(([number,imageSha256])=>({number,imageSha256})),excludedPages:excluded,outcomes,lessonRanges:lessons.map(l=>({id:l.id,title:l.title,page:l.page})),attestation:'مراجعة المعلم لاستخراج محلي؛ ليس تصنيفًا وزاريًا آليًا'};
 if(!only(draft.policy,['reference','edition','modes'])||!text(draft.policy.reference,350)||!text(draft.policy.edition,100)||!draft.policy.modes||typeof draft.policy.modes!=='object')fail(400,'حدد مرجع سياسة التقويم الفعلي.');
 const allowed=continuous?['skill']:coverage==='selected-practice'?['diagnostic','remedial-pre','remedial-post']:['diagnostic','remedial-pre','remedial-post','monthly1','monthly2','final-first','final-alternate','final-second'];
 // Optional matching blocks must never make an existing source invalid because
 // a concept set was repeated across reviewed lessons. Keep the first exact set;
 // distinct reviewed source items and all prior nonmatching items remain intact.
 const seenMatching=new Set();for(const lesson of lessons)for(const skill of lesson.skills)skill.items=skill.items.filter(i=>{if(i.type!=='matching')return true;const identity=JSON.stringify(Object.entries(i.answer).sort(([a],[b])=>a.localeCompare(b)));if(seenMatching.has(identity))return false;seenMatching.add(identity);return true;});
 const seenExtras=new Set();for(const l of lessons)for(const sk of l.skills)sk.items=sk.items.filter(i=>{if(!['fill-blank','short-answer'].includes(i.type))return true;const k=i.type+'|'+i.prompt;if(seenExtras.has(k))return false;seenExtras.add(k);return true;});
 const availableMatching=!continuous&&lessons.some(l=>l.skills.some(s=>s.items.some(i=>i.type==='matching'))),modeTypes=continuous?['performance']:['multiple-choice','true-false',...(availableMatching?['matching']:[])],monthlyTypes=[...modeTypes,...['fill-blank','short-answer'].filter(t=>lessons.some(l=>l.skills.some(s=>s.items.some(i=>i.type===t))))],modes={};
 for(const [name,v] of Object.entries(draft.policy.modes)){if(!allowed.includes(name)||!only(v,['total','minutes','minItemsPerSkill'])||name==='final-second'&&scope.semester!==2)fail(400,'راجع نمط التقويم المعتمد.');modes[name]={...v,types:name.startsWith('monthly')?monthlyTypes:modeTypes,allowedSemesters:[book.semester]};}
 const source=M.validateSource({title:book.label+(coverage==='selected-practice'?' — نطاق تدريبي جزئي مراجع':' — بنك بنود أصلي مقترح'),edition:book.academicEdition+' / فصل '+book.semester,grade:meta.grade,subject:meta.subject,reference:book.fileUrl+' | SHA256 '+book.sha256+' | فهرس '+sha(index),policy:{reference:draft.policy.reference,edition:draft.policy.edition,approved:true,assessment:continuous?'continuous':'written',weightMethod:'outcomes',...(availableMatching?{manualOnlyMatching:true}:{}),modes},lessons},meta.grade,meta.subject);
 return {source,index};
}
module.exports={types,subjects,build};
