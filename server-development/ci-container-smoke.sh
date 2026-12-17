#!/usr/bin/env bash
# Synthetic CI only; no published image, host binding, or school database.
set -euo pipefail
: "${HANI_CI_PG_CONTAINER:?missing CI service}"
[[ "${GITHUB_ACTIONS:-}" == true && "$HANI_CI_PG_CONTAINER" =~ ^[a-f0-9]{64}$ ]] || exit 2
tag="hani-central-ci:${GITHUB_RUN_ID:-local}"
docker build --tag "$tag" .
docker run --rm --network none --entrypoint node "$tag" -e '
const assert=require("node:assert/strict");
assert.notEqual(process.getuid(),0);
require("pg"); require("pdf-lib");
const {assets,start}=require("./server-development/start.cjs");
const a=assets();
assert.ok(a["/hani-portal.html"]);
assert.ok(a["/hani-attendance-ui.html"]);
assert.ok(a["/hani-sequential-ui.html"]);
assert.ok(!a["/legacy-v5.html"]);
start({}).then(()=>{throw Error("Unexpected startup")},e=>assert.match(e.message,/HANI_DATABASE_URL required/));
'
# Use the existing ephemeral CI PostgreSQL network; never expose a host port.
network="$(docker inspect --format '{{range $name, $value := .NetworkSettings.Networks}}{{$name}}{{end}}' "$HANI_CI_PG_CONTAINER")"
[[ -n "$network" ]] || exit 3
docker run --rm --network "$network" -e HANI_DATABASE_URL="postgresql://hani_test:isolated_ci_only@postgres:5432/hani_test" --entrypoint node "$tag" -e '
const assert=require("node:assert/strict");
const {start}=require("./server-development/start.cjs");
(async()=>{const s=await start({HANI_DATABASE_URL:process.env.HANI_DATABASE_URL,HANI_LOCAL_ACCEPTANCE:"1",PORT:"0"});try{
const base="http://127.0.0.1:"+s.server.address().port;
for(const p of ["/healthz","/readyz","/hani-portal.html","/hani-sequential-ui.html","/hani-attendance-ui.html"]){const r=await fetch(base+p);assert.equal(r.status,200,p);await r.arrayBuffer()}
assert.equal((await fetch(base+"/api/signing/me")).status,401);
console.log("Verified isolated container startup");
}finally{await s.close()}})().catch(e=>{console.error(e.message);process.exitCode=1});
'
