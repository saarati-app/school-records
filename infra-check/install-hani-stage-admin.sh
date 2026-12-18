#!/bin/bash
# One-time owner-authorized installation. Does not touch application data.
set -euo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
[[ $(id -u) == 0 && $# == 0 ]] || exit 2
test "$(id -u hani-ci)" != 0
old=/usr/local/bin/hani-ci-probe
test -f "$old.original"
echo "bb57baeafd0126351b72c321497f88e51ecd0fe17f480a0ea8c7ffa488c0de0a  $old" | sha256sum -c -
for path in /etc/hani-stage-admin /etc/sudoers.d/hani-stage-admin /usr/local/sbin/hani-stage-admin /usr/local/libexec/hani-stage-admin-body /usr/local/libexec/hani-stage-db-wait; do
 [[ ! -e "$path" && ! -L "$path" ]] || { echo "Existing administrative configuration preserved"; exit 3; }
done
work=$(mktemp -d)
done_ok=false
rollback(){
 rc=$?
 trap - EXIT
 if [[ "$done_ok" != true ]]; then
  if [[ -f "$work/original" ]]; then install -o root -g root -m 0755 "$work/original" "$old"; fi
  rm -f /etc/sudoers.d/hani-stage-admin /usr/local/sbin/hani-stage-admin /usr/local/libexec/hani-stage-admin-body /usr/local/libexec/hani-stage-db-wait
  if [[ -d /etc/hani-stage-admin ]]; then rm -f /etc/hani-stage-admin/expires /etc/hani-stage-admin/operation.lock; rmdir /etc/hani-stage-admin || true; fi
 fi
 rm -rf -- "$work"
 exit "$rc"
}
trap rollback EXIT
cp -a "$old" "$work/original"
cat > "$work/dispatcher" <<'HANI_EMBED_0'
#!/usr/bin/env bash
# Root-owned restricted SSH dispatcher; executes only as the existing unprivileged deploy account.
set -euo pipefail
umask 077
export PATH=/usr/bin:/bin
[[ $(id -un) == hani-ci && $(id -u) != 0 ]] || exit 2
cmd=${SSH_ORIGINAL_COMMAND:-}
case "$cmd" in
  probe|run\ *) exec /usr/local/bin/hani-ci-probe.original ;;
esac
# Root operations are restricted by a root-owned, expiring sudo helper.
if [[ "$cmd" =~ ^stage-admin\ (status|boot|renew|reload)$ ]]; then
  exec sudo -n -- /usr/local/sbin/hani-stage-admin "${BASH_REMATCH[1]}"
fi
if [[ "$cmd" =~ ^stage-admin\ public\ ([0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3})$ ]]; then
  exec sudo -n -- /usr/local/sbin/hani-stage-admin public "${BASH_REMATCH[1]}"
fi
state="$HOME/.hani-mrfqy-staging"
if [[ "$cmd" == stage-status ]]; then
  if [[ ! -f "$state/release.sha" ]]; then echo HANI_STAGE_NOT_INITIALIZED; exit 0; fi
  release=$(cat "$state/release.sha")
  [[ "$release" =~ ^[[:xdigit:]]{40}$ ]] || exit 3
  curl -fsS --max-time 10 --cacert "$state/tls.crt" https://127.0.0.1:18443/readyz >/dev/null
  test "$(podman exec hani-mrfqy-stage-db psql -X -U postgres -d hani_acceptance -Atqc 'SELECT 1')" = 1
  echo "HANI_STAGE_READY $release"
  exit 0
fi
[[ "$cmd" =~ ^stage-(init|update)\ ([0-9a-f]{40})\ ([0-9]{1,20})\ ([0-9]{1,20})$ ]] || { echo 'Restricted staging command rejected'; exit 2; }
action=${BASH_REMATCH[1]}
sha=${BASH_REMATCH[2]}
full=${BASH_REMATCH[3]}
rehearsal=${BASH_REMATCH[4]}
repo=https://github.com/saarati-app/school-records.git
branch=hani-v5-6-development
export GIT_TERMINAL_PROMPT=0 GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null
exec 9>"$HOME/.hani-stage-operation-v2.lock"
flock -n 9 || { echo 'Staging operation already running'; exit 4; }
# No arbitrary refs: must be the current designated development branch head.
head=$(git ls-remote --exit-code "$repo" "refs/heads/$branch" | cut -f1)
[[ "$head" == "$sha" ]] || { echo 'Release is not the current development head'; exit 5; }
verify_run(){
  curl -fsS --connect-timeout 10 --max-time 30 "https://api.github.com/repos/saarati-app/school-records/actions/runs/$1" |
    python3 -c 'import json,sys; r=json.load(sys.stdin); sys.exit(0 if r["head_sha"]==sys.argv[1] and r["head_branch"]=="hani-v5-6-development" and r["event"]=="push" and r["workflow_id"]==int(sys.argv[2]) and r["status"]=="completed" and r["conclusion"]=="success" and r["repository"]["full_name"]=="saarati-app/school-records" else 1)' "$sha" "$2"
}
verify_run "$full" 456464363
verify_run "$rehearsal" 459580375
echo HANI_STAGE_RELEASE_CI_VERIFIED
work=$(mktemp -d "$HOME/.hani-stage-release.XXXXXX")
trap 'rm -rf -- "$work"' EXIT
git -c core.hooksPath=/dev/null clone --quiet --depth 1 --single-branch --branch "$branch" "$repo" "$work/source"
cd "$work/source"
[[ $(git rev-parse HEAD) == "$sha" && -z $(git status --porcelain) ]] || exit 5
case "$action" in
  init) script=deploy/mrfqy-staging-first.sh ;;
  update) script=deploy/mrfqy-staging-update.sh ;;
esac
[[ -f "$script" && ! -L "$script" ]] || { echo 'Requested staging operation not implemented in reviewed release'; exit 6; }
# Keep the lock in this dispatcher, not in Podman/conmon or other descendants.
HANI_STAGING_CONFIRM=INITIALIZE_SYNTHETIC_MRFQY_ONLY bash "$script" "$sha" 9>&-


HANI_EMBED_0
cat > "$work/wrapper" <<'HANI_EMBED_1'
#!/bin/bash
set -euo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
[[ $(id -u) == 0 && $# -ge 1 && $# -le 2 ]] || exit 2
case "$1" in
 status|boot|renew|reload) [[ $# == 1 ]] || exit 2 ;;
 public) [[ $# == 2 ]] || exit 2 ;;
 *) exit 2 ;;
esac
exec flock -n -E 4 -o /etc/hani-stage-admin/operation.lock /usr/local/libexec/hani-stage-admin-body "$@"

HANI_EMBED_1
cat > "$work/body" <<'HANI_EMBED_2'
#!/bin/bash
# Temporary, narrowly scoped root operations for Hani synthetic staging.
set -euo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
[[ $(id -u) == 0 && $# -ge 1 && $# -le 2 ]] || exit 2
action=$1
case "$action" in
  status|boot|renew|reload) [[ $# == 1 ]] || exit 2 ;;
  public) [[ $# == 2 ]] || exit 2 ;;
  *) exit 2 ;;
esac
root=/etc/hani-stage-admin
[[ -d "$root" && ! -L "$root" && -f "$root/expires" && ! -L "$root/expires" ]] || exit 3
expiry=$(cat "$root/expires")
[[ "$expiry" =~ ^[0-9]{10}$ && $(date +%s) -lt "$expiry" ]] || { echo HANI_ADMIN_EXPIRED; exit 3; }
home=$(getent passwd hani-ci | cut -d: -f6)
uid=$(id -u hani-ci)
[[ "$home" =~ ^/[A-Za-z0-9/_-]+$ && "$uid" =~ ^[0-9]+$ && "$uid" != 0 ]] || exit 5
state="$home/.hani-mrfqy-staging"
name=hani-mrfqy-stage-ip
certdir="/etc/letsencrypt/live/$name"
conf=/etc/nginx/conf.d/hani-mrfqy-stage.conf
certbot=/snap/bin/certbot
webroot=/var/www/hani-mrfqy-acme
write_config(){
  local mode=$1 temp
  temp=$(mktemp /etc/nginx/conf.d/.hani-stage.XXXXXX)
  {
    cat <<EOF
server {
  listen 80;
  server_name $ip;
  location ^~ /.well-known/acme-challenge/ { root $webroot; default_type text/plain; try_files \$uri =404; }
EOF
    if [[ "$mode" == tls ]]; then
      echo '  location / { return 308 https://$host$request_uri; }'
    else
      echo '  location / { return 404; }'
    fi
    echo '}'
    if [[ "$mode" == tls ]]; then
      cat <<EOF
limit_req_zone \$binary_remote_addr zone=hani_stage_login:1m rate=10r/m;
server {
  listen 443 ssl;
  server_name $ip;
  ssl_certificate $certdir/fullchain.pem;
  ssl_certificate_key $certdir/privkey.pem;
  ssl_protocols TLSv1.2 TLSv1.3;
  client_max_body_size 64m;
  add_header Strict-Transport-Security "max-age=86400" always;
  proxy_ssl_verify on;
  proxy_ssl_trusted_certificate $root/backend.crt;
  proxy_ssl_name localhost;
  proxy_ssl_server_name on;
  proxy_http_version 1.1;
  proxy_set_header Host \$http_host;
  proxy_set_header X-Forwarded-Proto https;
  proxy_set_header X-Real-IP \$remote_addr;
  proxy_set_header X-Forwarded-For \$remote_addr;
  proxy_read_timeout 120s;
  location = /api/signing/login {
    limit_req zone=hani_stage_login burst=10 nodelay;
    limit_req_status 429;
    proxy_pass https://127.0.0.1:18443;
  }
  location / { proxy_pass https://127.0.0.1:18443; }
}
EOF
    fi
  } > "$temp"
  chmod 644 "$temp"
  if [[ -f "$conf" ]]; then cp -a "$conf" "$root/previous-nginx.conf"; else rm -f "$root/previous-nginx.conf"; fi
  mv -T "$temp" "$conf"
  if ! nginx -t; then
    if [[ -f "$root/previous-nginx.conf" ]]; then cp -a "$root/previous-nginx.conf" "$conf"; else rm -f "$conf"; fi
    exit 6
  fi
  if systemctl is-active --quiet nginx; then systemctl reload nginx; else systemctl start nginx; fi
}
case "$action" in
status)
  echo HANI_ADMIN_ACTIVE
  if [[ -f "$root/public-ip" && -f "$certdir/fullchain.pem" ]] && systemctl is-active --quiet nginx; then
    if openssl x509 -checkend 3600 -noout -in "$certdir/fullchain.pem" >/dev/null; then echo HANI_PUBLIC_CERT_PRESENT; fi
  fi
  if systemctl is-enabled --quiet hani-stage-cert-renew.timer; then echo HANI_CERT_AUTO_RENEW_ENABLED; fi
  if systemctl is-enabled --quiet hani-stage-boot.service; then echo HANI_BOOT_ENABLED; fi
  ;;
boot)
  # Root-owned unit runs only fixed Podman operations as the non-root deployment identity.
  loginctl enable-linger hani-ci
  systemctl start "user@$uid.service"
  cat > /etc/systemd/system/hani-stage-boot.service <<EOF
[Unit]
Description=Hani synthetic staging rootless container startup
After=network-online.target user@$uid.service
Wants=network-online.target
Requires=user@$uid.service
[Service]
Type=oneshot
User=hani-ci
Environment=HOME=$home
Environment=XDG_RUNTIME_DIR=/run/user/$uid
ExecStart=/usr/bin/podman start hani-mrfqy-stage-db
ExecStart=/usr/local/libexec/hani-stage-db-wait
ExecStart=/usr/bin/podman start hani-mrfqy-stage-app
RemainAfterExit=yes
TimeoutStartSec=180
[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable --now hani-stage-boot.service
  echo HANI_BOOT_ENABLED
  ;;
public)
  ip=$2
  python3 -c 'import ipaddress,sys; a=ipaddress.IPv4Address(sys.argv[1]); sys.exit(0 if a.is_global and not a.is_multicast and not a.is_reserved else 1)' "$ip"
  if [[ -f "$root/public-ip" ]]; then
    [[ $(cat "$root/public-ip") == "$ip" ]] || { echo HANI_PUBLIC_IP_CHANGE_REQUIRES_OWNER; exit 5; }
  else
    # A different existing web service must not be taken over.
    [[ -z $(ss -H -ltn '( sport = :80 or sport = :443 )') ]] || { echo HANI_WEB_PORTS_ALREADY_IN_USE; exit 5; }
    printf '%s\n' "$ip" > "$root/public-ip"
  fi
  # Read the backend certificate as its owner, never as root through a user-controlled path.
  runuser -u hani-ci -- cat "$state/tls.crt" | openssl x509 -out "$root/backend.crt.new"
  openssl x509 -in "$root/backend.crt.new" -noout -checkhost localhost | grep -q 'does match'
  curl -fsS --max-time 10 --cacert "$root/backend.crt.new" https://127.0.0.1:18443/readyz >/dev/null
  mv -T "$root/backend.crt.new" "$root/backend.crt"
  if ! command -v nginx >/dev/null || ! command -v snap >/dev/null; then
    apt-get update
    DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends nginx snapd
  fi
  if [[ ! -x "$certbot" ]]; then snap install certbot --classic; fi
  if command -v ufw >/dev/null && LC_ALL=C ufw status | grep -qx "Status: active"; then
    ufw allow 80/tcp
    ufw allow 443/tcp
  fi
  "$certbot" --version | python3 -c 'import re,sys; m=re.search(r"(\d+)\.(\d+)",sys.stdin.read()); sys.exit(0 if m and tuple(map(int,m.groups())) >= (5,4) else 1)'
  install -d -m 755 "$webroot" "$webroot/.well-known" "$webroot/.well-known/acme-challenge"
  # Preserve working HTTPS during retries. Only create HTTP-only config on first issue.
  if [[ ! -s "$certdir/fullchain.pem" ]]; then
    write_config http
    "$certbot" certonly --non-interactive --agree-tos --register-unsafely-without-email --cert-name "$name" --preferred-profile shortlived --webroot --webroot-path "$webroot" --ip-address "$ip"
  fi
  openssl x509 -checkip "$ip" -noout -in "$certdir/fullchain.pem" | grep -q 'does match'
  write_config tls
  curl -fsS --connect-timeout 10 --max-time 20 --connect-to "$ip:443:127.0.0.1:443" "https://$ip/readyz" >/dev/null
  test "$(curl -sS --max-time 10 --connect-to "$ip:443:127.0.0.1:443" -o /dev/null -w '%{http_code}' "https://$ip/api/signing/me")" = 401
  systemctl enable nginx
  # Renewal persists after the temporary sudo delegation expires.
  install -d -m 755 /etc/letsencrypt/renewal-hooks/deploy
  cat > /etc/letsencrypt/renewal-hooks/deploy/hani-mrfqy-stage <<'EOF'
#!/bin/sh
set -eu
[ "${RENEWED_LINEAGE:-}" = /etc/letsencrypt/live/hani-mrfqy-stage-ip ] || exit 0
/usr/sbin/nginx -t
/usr/bin/systemctl reload nginx
EOF
  chmod 755 /etc/letsencrypt/renewal-hooks/deploy/hani-mrfqy-stage
  cat > /etc/systemd/system/hani-stage-cert-renew.service <<EOF
[Unit]
Description=Renew Hani staging IP certificate
[Service]
Type=oneshot
ExecStart=$certbot renew --cert-name $name --quiet
EOF
  cat > /etc/systemd/system/hani-stage-cert-renew.timer <<'EOF'
[Unit]
Description=Automatic Hani staging certificate renewal
[Timer]
OnCalendar=*-*-* 00,12:00:00
RandomizedDelaySec=15m
Persistent=true
[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload
  systemctl enable --now hani-stage-cert-renew.timer
  "$certbot" renew --cert-name "$name" --dry-run
  echo HANI_PUBLIC_HTTPS_READY
  ;;
renew)
  [[ -f "$root/public-ip" && -s "$certdir/fullchain.pem" ]] || exit 5
  "$certbot" renew --cert-name "$name"
  echo HANI_RENEW_CHECK_OK
  ;;
reload)
  [[ -f "$conf" && -s "$certdir/fullchain.pem" ]] || exit 5
  nginx -t
  systemctl reload nginx
  echo HANI_PROXY_RELOAD_OK
  ;;
esac

HANI_EMBED_2
cat > "$work/dbwait" <<'HANI_EMBED_3'
#!/bin/bash
set -euo pipefail
export PATH=/usr/bin:/bin
for i in $(seq 1 60); do
 if podman exec hani-mrfqy-stage-db pg_isready -h 127.0.0.1 -U postgres -d hani_acceptance >/dev/null 2>&1; then exit 0; fi
 sleep 2
done
exit 1

HANI_EMBED_3
cat > "$work/sudoers" <<'HANI_SUDOERS'
hani-ci ALL=(root) NOPASSWD: /usr/local/sbin/hani-stage-admin status, /usr/local/sbin/hani-stage-admin boot, /usr/local/sbin/hani-stage-admin renew, /usr/local/sbin/hani-stage-admin reload, /usr/local/sbin/hani-stage-admin public *
HANI_SUDOERS
for f in dispatcher wrapper body dbwait; do bash -n "$work/$f"; done
visudo -cf "$work/sudoers"
mkdir -p /usr/local/libexec
install -d -o root -g root -m 0700 /etc/hani-stage-admin
date -d '+30 days' +%s > /etc/hani-stage-admin/expires
install -o root -g root -m 0755 "$work/wrapper" /usr/local/sbin/hani-stage-admin
install -o root -g root -m 0700 "$work/body" /usr/local/libexec/hani-stage-admin-body
install -o root -g root -m 0755 "$work/dbwait" /usr/local/libexec/hani-stage-db-wait
install -o root -g root -m 0440 "$work/sudoers" /etc/sudoers.d/hani-stage-admin
visudo -c
sudo -u hani-ci sudo -n -- /usr/local/sbin/hani-stage-admin status | grep -qx HANI_ADMIN_ACTIVE
if sudo -u hani-ci sudo -n -- /usr/bin/id >/dev/null 2>&1; then echo 'Unexpected broader sudo permission; aborting'; exit 5; fi
if sudo -u hani-ci sudo -n -- /usr/local/sbin/hani-stage-admin public '127.0.0.1' >/dev/null 2>&1; then echo 'Unexpected private address acceptance'; exit 5; fi
install -o root -g root -m 0755 "$work/dispatcher" "$old.new"
mv -T "$old.new" "$old"
done_ok=true
echo HANI_ADMIN_DELEGATION_READY
