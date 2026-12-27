'use strict';
function human(v){return typeof v==='string'&&v.trim()&&v.trim().length<=150&&!/[\p{Cc}\p{Cf}]/u.test(v.trim())?v.trim():'';}
async function profile(c,a,{readOnly=false}={}){const ready=(await c.query("SELECT to_regclass('public.hani_legacy_stage') IS NOT NULL AS ready")).rows[0]?.ready;if(!ready)return {};const stage=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1'+(readOnly?'':' FOR SHARE'),[a.school])).rows[0]?.payload;return {schoolName:human(stage?.school),directorName:human(stage?.director)};}
module.exports={profile,human};
