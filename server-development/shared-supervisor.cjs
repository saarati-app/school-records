'use strict';
const {createHash,randomBytes,scrypt}=require('node:crypto'),{promisify}=require('node:util'),derive=promisify(scrypt);
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const sharedId=school=>'supervisor-shared-'+createHash('sha256').update(school).digest('hex').slice(0,24);
const isShared=id=>typeof id==='string'&&/^supervisor-shared-[a-f0-9]{24}$/.test(id);
const durations=['1h','2h','3h','24h','manual'];
function duration(input){let d=input.duration===undefined?'1h':input.duration;if(!durations.includes(d)||d==='manual'&&input.confirmPersistent!==true||d!=='manual'&&input.confirmPersistent===true)fail(400,'اختر مدة محددة أو أكد استمرار الرابط حتى الإلغاء.');return d==='manual'?0:parseInt(d);}
function shape(row,now){const expires=row?.shared_expires_at,issued=row?.shared_issued_at,d=row?.shared_duration,legacy=!!row?.credential_account&&!issued&&expires===null&&d===null,valid=!!issued&&[0,1,2,3,24].includes(d),active=legacy||valid&&(d===0||expires&&expires>now);return {state:active?'active':valid?'expired':'closed',enabled:!!active,legacy,duration:legacy?'legacy':valid?(d===0?'manual':d+'h'):null,issuedAt:valid?issued:null,expiresAt:valid?expires:null,serverTime:now};}
async function status(c,manager){const r=await c.query("SELECT k.account AS credential_account,k.shared_issued_at,k.shared_expires_at,k.shared_duration,statement_timestamp() AS now FROM (SELECT 1) seed LEFT JOIN hani_sign_accounts a ON a.id=$1 AND a.school=$2 AND a.role='supervisor' AND a.active=true LEFT JOIN hani_sign_credentials k ON k.account=a.id",[sharedId(manager.school),manager.school]);return shape(r.rows[0],r.rows[0].now);}
async function change(c,manager,input,{legacyGate=false}={}){if(typeof input.enabled!=='boolean')fail(400,'Invalid request');const hours=input.enabled?duration(input):null;const id=sharedId(manager.school);
 if(input.account!==undefined&&input.account!==id)fail(403,'Supervisor not authorized');
 await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',['shared-supervisor:'+manager.school]);
 // The existing shared QR is rotated only through an explicit issue action.
 // New scoped path never touches personal named accounts. Historical gate
 // remains compatible with its documented all-supervisor revocation semantics.
 if(legacyGate){await c.query("DELETE FROM hani_sign_credentials WHERE account IN (SELECT id FROM hani_sign_accounts WHERE school=$1 AND role='supervisor')",[manager.school]);await c.query("DELETE FROM hani_sign_sessions WHERE account IN (SELECT id FROM hani_sign_accounts WHERE school=$1 AND role='supervisor')",[manager.school]);}
 if(!input.enabled){await c.query('DELETE FROM hani_sign_credentials WHERE account=$1',[id]);await c.query('DELETE FROM hani_sign_sessions WHERE account=$1',[id]);return {...await status(c,manager),account:id};}
 await c.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,'supervisor') ON CONFLICT DO NOTHING",[id,manager.school]);
 const r=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role='supervisor' AND active=true FOR SHARE",[id,manager.school]);if(!r.rowCount)fail(409,'Shared supervisor account unavailable');
 const code=randomBytes(32).toString('hex'),salt=randomBytes(24).toString('hex'),hash=(await derive(code,salt,64)).toString('hex');
 await c.query("INSERT INTO hani_sign_credentials(account,salt,secret_hash,shared_issued_at,shared_expires_at,shared_duration) VALUES($1,$2,$3,transaction_timestamp(),CASE WHEN $4::smallint=0 THEN NULL ELSE transaction_timestamp()+$4::smallint*interval '1 hour' END,$4) ON CONFLICT(account) DO UPDATE SET salt=EXCLUDED.salt,secret_hash=EXCLUDED.secret_hash,failures=0,blocked_until=NULL,shared_issued_at=EXCLUDED.shared_issued_at,shared_expires_at=EXCLUDED.shared_expires_at,shared_duration=EXCLUDED.shared_duration",[id,salt,hash,hours]);
 await c.query('DELETE FROM hani_sign_sessions WHERE account=$1',[id]);return {...await status(c,manager),account:id,code};
}
// Use json projection for old-schema nonshared sessions; any shared session
// without a credential is denied. Existing legacy credential retains its prior lifetime; only new grants require explicit metadata.
const liveShareSQL=(account='a')=>`(${account}.role<>'supervisor' OR ${account}.id !~ '^supervisor-shared-[a-f0-9]{24}$' OR EXISTS(SELECT 1 FROM hani_sign_credentials qr WHERE qr.account=${account}.id AND (((to_jsonb(qr)->>'shared_issued_at') IS NULL AND (to_jsonb(qr)->>'shared_duration') IS NULL AND (to_jsonb(qr)->>'shared_expires_at') IS NULL) OR ((to_jsonb(qr)->>'shared_issued_at') IS NOT NULL AND ((to_jsonb(qr)->>'shared_duration')='0' OR ((to_jsonb(qr)->>'shared_duration') IN ('1','2','3','24') AND (to_jsonb(qr)->>'shared_expires_at')::timestamptz>statement_timestamp()))))))`;
module.exports={sharedId,isShared,durations,duration,status,change,liveShareSQL};
