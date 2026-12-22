'use strict';
// Native cancellation mirrors the sequential state to its exact raw record,
// retaining the original template, source bytes, number and previous snapshots.
const {inventory}=require('./legacy-inventory.cjs'),{nativeRef}=require('./document-numbers.cjs');
const known=id=>typeof id==='string'&&/^v5-(?:meeting|native)-[a-f0-9]{64}$/.test(id);
async function lock(c,a,id){if(known(id))await c.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',['native-cancellation:'+a.school,id]);}
async function mark(c,a,r){
 if(!known(r.id)||!r.cancelled)return false;
 const number=await c.query('SELECT creator,number::text FROM hani_document_numbers WHERE school=$1 AND reference=$2',[a.school,r.id]);
 if(!number.rowCount||!r.transactionNumber||String(number.rows[0].number)!==String(r.transactionNumber))throw Object.assign(Error('Native transaction identity unavailable'),{status:409});
 const prior=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR UPDATE',[a.school])).rows[0];
 if(!prior)return false; // Central record can exist without a corresponding raw document.
 const payload=prior.payload,creator={id:number.rows[0].creator};let matches=[];
 for(const kind of ['meetings','letters','duties'])for(const row of payload[kind]||[])if(nativeRef(creator,kind,String(row.id))===r.id)matches.push(row);
 if(!matches.length)return false;
 if(matches.length!==1||String(matches[0].transactionNumber)!==String(r.transactionNumber))throw Object.assign(Error('Native record identity conflict'),{status:409});
 const row=matches[0];row.cancelled2026={record:r.id,version:r.version,...r.cancelled};
 const manifest=inventory(payload),json=JSON.stringify(payload);
 const changed=await c.query('UPDATE hani_legacy_stage SET revision=revision+1,payload=$2::jsonb,updated_by=$3,updated_at=now() WHERE school=$1 AND revision=$4 RETURNING revision',[a.school,json,a.id,prior.revision]);
 if(changed.rowCount!==1)throw Object.assign(Error('Native record revision changed'),{status:409});
 await c.query('INSERT INTO hani_legacy_stage_history(school,revision,payload,sha256,updated_by) VALUES($1,$2,$3::jsonb,$4,$5)',[a.school,changed.rows[0].revision,json,manifest.sha256,a.id]);
 return true;
}
module.exports={known,lock,mark};
