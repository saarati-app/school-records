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
  HANI_HODOOR_MANAGER:config.manager,HANI_HODOOR_HTTPS_ORIGIN:config.origin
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
module.exports={sql};
