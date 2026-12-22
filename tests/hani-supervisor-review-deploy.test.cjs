'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),{spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('review release manifest exact SQL, controlled backup and verified restore precede migration and restart',()=>{
 const sql=read('server-development/supervisor-reviews.sql'),script=read('deploy/mrfqy-staging-update.sh');
 assert.equal(read('deploy/supervisor-review-release.txt').trim(),'SYNTHETIC_SUPERVISOR_REVIEW_V1 '+createHash('sha256').update(sql).digest('hex'));
 assert.equal(spawnSync('bash',['-n',path.join(root,'deploy/mrfqy-staging-update.sh')]).status,0);
 const anchors=['podman stop --time 20 "$app"','pg_dump -U postgres','pg_restore -U postgres','supervisor_review_apply "$verify"','supervisor_review_apply hani_acceptance','podman restart --time 20 "$db"','HANI_SUPERVISOR_REVIEW_HOSTED_READY'];
 let previous=-1;for(const a of anchors){const i=script.indexOf(a,previous+1);assert.ok(i>previous,a);previous=i}
 assert.match(script,/GRANT SELECT, INSERT ON public\.hani_sign_supervisor_reviews TO hani/);
 assert.match(script,/supervisor_review_ready hani_acceptance/);
 assert.match(script,/supervisor-review-restored/);assert.match(script,/supervisor-review-live/);
 assert.match(script,/table_count" == 38/);
 assert.match(sql,/CREATE TABLE IF NOT EXISTS/);assert.match(sql,/REVOKE ALL/);
});
