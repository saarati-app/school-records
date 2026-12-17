#!/usr/bin/env bash
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true ]]
dir="$(mktemp -d)"
name="hani-managed-tls-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
trap 'docker rm -f "$name" >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=Hani-CI-CA -keyout "$dir/ca.key" -out "$dir/ca.pem"
openssl req -newkey rsa:2048 -nodes -subj /CN=localhost -keyout "$dir/server.key" -out "$dir/server.csr"
printf 'subjectAltName=DNS:localhost\nextendedKeyUsage=serverAuth\n' > "$dir/ext"
openssl x509 -req -in "$dir/server.csr" -CA "$dir/ca.pem" -CAkey "$dir/ca.key" -CAcreateserial -days 1 -extfile "$dir/ext" -out "$dir/server.crt"
docker run -d --name "$name" -e POSTGRES_USER=hani_tls -e POSTGRES_PASSWORD=synthetic_tls_only -e POSTGRES_DB=hani_tls -p 127.0.0.1::5432 postgres:16 > /dev/null
for i in $(seq 1 45); do if docker exec "$name" pg_isready -U hani_tls -d hani_tls >/dev/null 2>&1 && docker exec "$name" test -f /var/lib/postgresql/data/PG_VERSION; then break; fi; sleep 1; done
docker cp "$dir/server.key" "$name:/tmp/hani-server.key"
docker cp "$dir/server.crt" "$name:/tmp/hani-server.crt"
docker exec -u root "$name" sh -ec 'chown postgres:postgres /tmp/hani-server.key /tmp/hani-server.crt; chmod 600 /tmp/hani-server.key'
docker exec "$name" psql -U hani_tls -d hani_tls -v ON_ERROR_STOP=1 -c "ALTER SYSTEM SET ssl_cert_file='/tmp/hani-server.crt'" -c "ALTER SYSTEM SET ssl_key_file='/tmp/hani-server.key'" -c "ALTER SYSTEM SET ssl='on'"
docker restart "$name" >/dev/null
for i in $(seq 1 45); do if docker exec "$name" pg_isready -U hani_tls -d hani_tls >/dev/null 2>&1; then break; fi; sleep 1; done
port="$(docker port "$name" 5432/tcp | sed -n 's/^127\.0\.0\.1://p')"
[[ "$port" =~ ^[0-9]+$ ]]
HANI_TLS_TEST_PORT="$port" HANI_TLS_TEST_CA="$dir/ca.pem" NODE_PATH="$RUNNER_TEMP/hani-tests/node_modules" node --test tests/hani-managed-tls-integration.test.cjs
