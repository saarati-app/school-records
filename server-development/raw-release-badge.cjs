'use strict';
// Render only the validated deployment metadata; never derive a release from the V5 model/version.
function apply(source,sha,at){
 if(!sha&&!at)return source;
 if(!/^[a-f0-9]{40}$/.test(sha||'')||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(at||'')||!Number.isFinite(Date.parse(at)))throw Error('Invalid hosted release metadata');
 const marker='<span class="version30">• الواجهة المستقرة</span>';
 if(source.split(marker).length!==2)throw Error('Hosted V5 release header changed');
 const stamp=new Intl.DateTimeFormat('ar-SA-u-ca-gregory',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Riyadh'}).format(new Date(at));
 const badge='<span id="haniPublishedRelease" data-release="'+sha+'" data-deployed-at="'+at+'" style="display:block;font-size:11px;line-height:1.35;margin-top:2px">آخر تحديث منشور: <bdi>'+sha.slice(0,7)+'</bdi> · <time datetime="'+at+'">'+stamp+'</time> (الرياض)</span>';
 return source.replace(marker,()=>marker+badge);
}
module.exports={apply};
