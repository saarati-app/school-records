'use strict';
// Generate the additive candidate DDL from the one canonical schema. The
// activation row is disabled at creation, and no existing tables are modified.
// Calling this module does not connect to a database or execute SQL.
const fs=require('node:fs'),path=require('node:path'),scope=require('./deployment-scope.cjs');
const literal=s=>"'"+s.replace(/'/g,"''")+"'";
function sql(config=scope.configuration()){
 if(config.mode!=='approved-coded')throw Error('Exact coded-only configuration required');
 // Validate even a caller-supplied config through the same strict parser.
 const c=scope.configuration({
  HANI_HODOOR_CODED_MODE:'APPROVED_CODED_V1',HANI_HODOOR_SCHOOL:config.school,HANI_HODOOR_DATABASE:config.database,
  HANI_HODOOR_MANAGER:config.manager,HANI_HODOOR_HTTPS_ORIGIN:config.origin,...(config.legacyNamespace?{HANI_HODOOR_CODED_LEGACY_NAMESPACE:'REVIEWED_LEGACY_NAMESPACE_V1'}:{})
 });
 const school=literal(c.school),db=literal(c.database),manager=literal(c.manager),origin=literal(c.origin);
 const source=fs.readFileSync(path.join(__dirname,'schema.sql'),'utf8');
 const guard=/^BEGIN;\s*DO \$\$ BEGIN[\s\S]+?END \$\$;\s*/;
 if(!guard.test(source)||!source.endsWith('COMMIT;\n'))throw Error('Canonical schema changed; review candidate migration');
 return source.replace(guard,()=>`BEGIN;
 DO $$ BEGIN
 IF current_database() <> ${db} OR NOT EXISTS (SELECT 1 FROM hani_sign_accounts WHERE school=${school} AND id=${manager} AND role='manager' AND active)
 THEN RAISE EXCEPTION 'Exact authorized database and manager required'; END IF;
 END $$;
 CREATE TABLE hani_hodoor_v2_deployment (
  school text PRIMARY KEY CHECK(school=${school}),
  manager text NOT NULL REFERENCES hani_sign_accounts(id) CHECK(manager=${manager}),
  origin text NOT NULL CHECK(origin=${origin}),
  enabled boolean NOT NULL DEFAULT false
 );
 INSERT INTO hani_hodoor_v2_deployment(school,manager,origin,enabled) VALUES(${school},${manager},${origin},false);
 REVOKE ALL ON hani_hodoor_v2_deployment FROM PUBLIC;
 `).replace('COMMIT;\n',`
 -- All imported data is restricted at the DB layer to the configured school.
 ${['binding','binding_registry','batch','revision','current','review','portal','draft_stage'].map(t=>'ALTER TABLE hani_hodoor_v2_'+t+' ADD CHECK(school='+school+');').join('\n')}
 COMMIT;\n`);
}
// Use a distinct migration-owner role; app role never controls activation.
const privileges=Object.freeze({deployment:['SELECT'],binding:['SELECT','INSERT'],binding_registry:['SELECT','INSERT'],batch:['SELECT','INSERT'],revision:['SELECT','INSERT'],current:['SELECT','INSERT','UPDATE'],review:['SELECT','INSERT'],portal:['SELECT','INSERT'],draft_stage:['SELECT','INSERT','UPDATE']});
function grants(role){
 if(typeof role!=='string'||!/^[A-Za-z_][A-Za-z0-9_-]{0,62}$/.test(role)||role==='postgres'||role==='PUBLIC')throw Error('Dedicated service role required');
 const name='"'+role+'"';
 return 'BEGIN;\n'+Object.entries(privileges).map(([table,rights])=>'REVOKE ALL ON hani_hodoor_v2_'+table+' FROM '+name+'; GRANT '+rights.join(',')+' ON hani_hodoor_v2_'+table+' TO '+name+';').join('\n')+'\nCOMMIT;\n';
}
function activation(config,enabled){
 if(typeof enabled!=='boolean'||config.mode!=='approved-coded')throw Error('Explicit reviewed scope and state required');
 const c=scope.configuration({HANI_HODOOR_CODED_MODE:'APPROVED_CODED_V1',HANI_HODOOR_SCHOOL:config.school,HANI_HODOOR_DATABASE:config.database,HANI_HODOOR_MANAGER:config.manager,HANI_HODOOR_HTTPS_ORIGIN:config.origin,...(config.legacyNamespace?{HANI_HODOOR_CODED_LEGACY_NAMESPACE:'REVIEWED_LEGACY_NAMESPACE_V1'}:{})});
 const school=literal(c.school),db=literal(c.database),manager=literal(c.manager),origin=literal(c.origin);
 return `BEGIN;
 SELECT pg_advisory_xact_lock(hashtext(${school}),194823);
 DO $$ BEGIN
 IF current_database()<>${db} THEN RAISE EXCEPTION 'Exact database required'; END IF;
 UPDATE hani_hodoor_v2_deployment SET enabled=${enabled?'true':'false'} WHERE school=${school} AND manager=${manager} AND origin=${origin};
 IF NOT FOUND THEN RAISE EXCEPTION 'Exact deployment row required'; END IF;
 END $$;
 COMMIT;`;
}
module.exports={sql,grants,activation,privileges};
