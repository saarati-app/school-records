#!/bin/bash
set -euo pipefail
test "$(id -u)" != 0
test "$(podman info --format '{{.Host.Security.Rootless}}')" = true
echo HANI_ROOTLESS_OK
id="hani-probe-$(date +%s)-$$"
pg="$id-pg"
web="$id-web"
cleanup(){ podman rm -f -v "$web" "$pg" >/dev/null 2>&1 || true; }
trap cleanup EXIT
podman pull docker.io/library/node:22-bookworm-slim
podman pull docker.io/library/postgres:16
podman run -d --name "$pg" -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" -e POSTGRES_DB=hani_probe docker.io/library/postgres:16 >/dev/null
ready=false
for i in $(seq 1 60); do
  if test "$(podman exec "$pg" psql -U postgres -d hani_probe -Atqc 'SELECT 42' 2>/dev/null || true)" = 42; then ready=true; break; fi
  sleep 2
done
test "$ready" = true
echo HANI_POSTGRES_QUERY_OK
deploy(){
  podman run -d --init --name "$web" -e VERSION="$1" -p 127.0.0.1::8080 docker.io/library/node:22-bookworm-slim node -e 'const server=require("http").createServer((req,res)=>res.end(process.env.VERSION)).listen(8080,"0.0.0.0");process.on("SIGTERM",()=>server.close(()=>process.exit(0)))' >/dev/null
  local endpoint
  endpoint=$(podman port "$web" 8080/tcp)
  for i in $(seq 1 30); do
    if test "$(curl -fsS --max-time 2 "http://$endpoint" 2>/dev/null || true)" = "$1"; then return 0; fi
    sleep 1
  done
  return 1
}
deploy version-A
echo HANI_WEB_DEPLOY_OK
podman stop --time 10 "$web" >/dev/null
podman rm "$web" >/dev/null
deploy version-B
echo HANI_WEB_UPDATE_OK
podman stop --time 10 "$web" >/dev/null
podman rm "$web" >/dev/null
deploy version-A
echo HANI_WEB_ROLLBACK_OK
podman stop --time 10 "$web" >/dev/null
podman stop --time 15 "$pg" >/dev/null
cleanup
trap - EXIT
echo HANI_AUTOMATIC_DEPLOY_PROBE_OK
