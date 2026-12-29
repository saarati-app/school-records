#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
source deploy/mrfqy-full-feature-lane-functions.sh
T=$(mktemp -d /tmp/hani-frozen-refresh-test.XXXXXX)
trap 'rm -rf -- "$T"' EXIT
state="$T/state"; mkdir -m700 "$state" "$T/work"
work="$T/work"; backup="$T/backup.dump"; head -c 8192 /dev/urandom > "$backup"; sha256sum "$backup" > "$backup.sha256"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=synthetic-proof-test -keyout "$T/key.pem" -out "$T/cert.pem" >/dev/null 2>&1
export HANI_FULL_FEATURE_FROZEN_REFRESH_CONFIRM=VERIFY_FROZEN_EXTERNAL_RESTORE_V1
export HANI_FULL_FEATURE_FROZEN_CERT_SHA="$(openssl x509 -in "$T/cert.pem" -noout -fingerprint -sha256 | cut -d= -f2 | tr -d :)"
newdir(){ HANI_FULL_FEATURE_FROZEN_REFRESH_DIR="$state/external-refresh-$1"; export HANI_FULL_FEATURE_FROZEN_REFRESH_DIR; mkdir -m700 "$HANI_FULL_FEATURE_FROZEN_REFRESH_DIR"; cp "$T/cert.pem" "$HANI_FULL_FEATURE_FROZEN_REFRESH_DIR/recipient.pem"; chmod 600 "$HANI_FULL_FEATURE_FROZEN_REFRESH_DIR/recipient.pem"; }
python3 - "$work" <<'PY'
import runpy,sys,pathlib,hashlib
m=runpy.run_path('deploy/mrfqy-full-feature-plan.py'); w=pathlib.Path(sys.argv[1]); h=hashlib.sha256(b'').hexdigest()
for t in m['BASE_TABLES']:(w/('hani_acceptance.'+t)).write_text(h+'\n')
PY
stopped=true; maintenance_started=true; verify_created=true; full_feature_apply_attempted=false
newdir success01; full_feature_refresh_gate
# Only a synthetic unit test: the helper emulates receipt delivery, not PostgreSQL restoration.
(
 dir="$HANI_FULL_FEATURE_FROZEN_REFRESH_DIR"
 for i in $(seq 1 100); do [[ -f "$dir/archive.sha256" ]] && break; sleep .1; done
 test -f "$dir/archive.sha256"
 openssl cms -decrypt -binary -inform DER -in "$dir/frozen.dump.cms" -recip "$T/cert.pem" -inkey "$T/key.pem" -out "$T/restore.dump"
 cmp -s "$T/restore.dump" "$backup"
 python3 - "$dir" "$work" <<'PY'
import pathlib,json,datetime,sys,runpy
m=runpy.run_path('deploy/mrfqy-full-feature-plan.py'); d=pathlib.Path(sys.argv[1]);w=pathlib.Path(sys.argv[2]); r=dict(format='HANI_EXTERNAL_BACKUP_PROOF_V1',source_release=m['LIVE'],source_database='hani_acceptance',archive_sha256=(d/'archive.sha256').read_text().strip(),verified_external_storage=True,independent_restore_verified=True,verified_at_utc=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),operator_reference='SYNTHETIC_UNIT_FIXTURE_ONLY',restored_table_sha256={t:(w/('hani_acceptance.'+t)).read_text().strip() for t in m['BASE_TABLES']});p=d/'receipt.tmp';p.write_text(json.dumps(r));p.chmod(0o600);p.rename(d/'frozen-receipt.json')
PY
) & worker=$!
full_feature_refresh_frozen; wait "$worker"; echo PASS_VALID_RECEIPT
# Exercise the actual entry point with matching and stale initial receipts.
verify=hani_verify_123_456
initial_dir="$HANI_FULL_FEATURE_FROZEN_REFRESH_DIR"
initial_receipt="$HANI_FULL_FEATURE_EXTERNAL_BACKUP_RECEIPT"
initial_file="$HANI_FULL_FEATURE_EXTERNAL_BACKUP_FILE"
initial_sha="$HANI_FULL_FEATURE_EXPECTED_BACKUP_SHA"
[[ "$initial_receipt" == "$initial_dir/frozen-receipt.json" && "$initial_file" == "$initial_dir/frozen.dump.cms" && "$initial_sha" == "$(cat "$initial_dir/archive.sha256")" ]]
full_feature_external_restore; echo PASS_DIRECT_MATCH
# Change one frozen table digest, leaving the valid initial receipt unchanged.
python3 - "$work" <<'PYSTALE'
import pathlib,runpy,sys
m=runpy.run_path('deploy/mrfqy-full-feature-plan.py')
(pathlib.Path(sys.argv[1])/('hani_acceptance.'+m['BASE_TABLES'][0])).write_text('1'*64+'\n')
PYSTALE
newdir stale001
sleep(){ python3 - "$HANI_FULL_FEATURE_FROZEN_REFRESH_DIR" "$work" "$initial_receipt" <<'PYRECEIPT'
import pathlib,json,sys,runpy
m=runpy.run_path('deploy/mrfqy-full-feature-plan.py');d=pathlib.Path(sys.argv[1]);w=pathlib.Path(sys.argv[2]);r=json.loads(pathlib.Path(sys.argv[3]).read_text());r['archive_sha256']=(d/'archive.sha256').read_text().strip();r['restored_table_sha256']={t:(w/('hani_acceptance.'+t)).read_text().strip() for t in m['BASE_TABLES']};p=d/'receipt.tmp';p.write_text(json.dumps(r));p.chmod(0o600);p.rename(d/'frozen-receipt.json')
PYRECEIPT
}
full_feature_external_restore; unset -f sleep
[[ "$HANI_FULL_FEATURE_EXTERNAL_BACKUP_RECEIPT" == "$HANI_FULL_FEATURE_FROZEN_REFRESH_DIR/frozen-receipt.json" && "$HANI_FULL_FEATURE_EXTERNAL_BACKUP_FILE" == "$HANI_FULL_FEATURE_FROZEN_REFRESH_DIR/frozen.dump.cms" && "$HANI_FULL_FEATURE_EXPECTED_BACKUP_SHA" == "$(cat "$HANI_FULL_FEATURE_FROZEN_REFRESH_DIR/archive.sha256")" && "$HANI_FULL_FEATURE_EXPECTED_BACKUP_SHA" != "$initial_sha" ]]
echo PASS_REFRESH_ENTRY_AND_JOURNAL_SHA
newdir timeout01; sleep(){ :; }; if full_feature_refresh_frozen; then exit 1; fi; echo PASS_TIMEOUT_REFUSAL; unset -f sleep
newdir cancel001; sleep(){ touch "$HANI_FULL_FEATURE_FROZEN_REFRESH_DIR/cancel"; }; if full_feature_refresh_frozen; then exit 1; fi; echo PASS_CANCEL_REFUSAL; unset -f sleep
newdir invalid01; sleep(){ printf '{}\n' > "$HANI_FULL_FEATURE_FROZEN_REFRESH_DIR/frozen-receipt.json"; }; if full_feature_refresh_frozen; then exit 1; fi; echo PASS_INVALID_RECEIPT; unset -f sleep
newdir wrongrow1; sleep(){ python3 - "$HANI_FULL_FEATURE_FROZEN_REFRESH_DIR" "$work" <<'PYTEST'
import pathlib,json,datetime,sys,runpy
m=runpy.run_path('deploy/mrfqy-full-feature-plan.py'); d=pathlib.Path(sys.argv[1]);w=pathlib.Path(sys.argv[2]); h={t:(w/('hani_acceptance.'+t)).read_text().strip() for t in m['BASE_TABLES']};h[m['BASE_TABLES'][0]]='0'*64
r=dict(format='HANI_EXTERNAL_BACKUP_PROOF_V1',source_release=m['LIVE'],source_database='hani_acceptance',archive_sha256=(d/'archive.sha256').read_text().strip(),verified_external_storage=True,independent_restore_verified=True,verified_at_utc=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),operator_reference='SYNTHETIC_UNIT_FIXTURE_ONLY',restored_table_sha256=h);p=d/'frozen-receipt.json';p.write_text(json.dumps(r));p.chmod(0o600)
PYTEST
}; if full_feature_refresh_frozen; then exit 1; fi; echo PASS_WRONG_TABLE_DIGEST_REFUSAL; unset -f sleep
newdir extra0012; touch "$HANI_FULL_FEATURE_FROZEN_REFRESH_DIR/unexpected"; if full_feature_refresh_gate; then exit 1; fi; echo PASS_EXTRA_FILE_REFUSAL
newdir symfail01; rm "$HANI_FULL_FEATURE_FROZEN_REFRESH_DIR/recipient.pem"; ln -s "$T/cert.pem" "$HANI_FULL_FEATURE_FROZEN_REFRESH_DIR/recipient.pem"; if full_feature_refresh_gate; then exit 1; fi; echo PASS_SYMLINK_REFUSAL
newdir modefail1; chmod 755 "$HANI_FULL_FEATURE_FROZEN_REFRESH_DIR"; if full_feature_refresh_gate; then exit 1; fi; echo PASS_MODE_REFUSAL
newdir certfail1; oldfp=$HANI_FULL_FEATURE_FROZEN_CERT_SHA; HANI_FULL_FEATURE_FROZEN_CERT_SHA=$(printf '0%.0s' {1..64}); if full_feature_refresh_gate; then exit 1; fi; HANI_FULL_FEATURE_FROZEN_CERT_SHA=$oldfp; echo PASS_CERT_REFUSAL
newdir applyfail1; full_feature_apply_attempted=true; if full_feature_refresh_frozen; then exit 1; fi; echo PASS_POST_APPLICATION_REFUSAL
full_feature_apply_attempted=false; stopped=false; if full_feature_refresh_frozen; then exit 1; fi; echo PASS_NOT_FROZEN_REFUSAL
unset HANI_FULL_FEATURE_FROZEN_REFRESH_DIR HANI_FULL_FEATURE_FROZEN_REFRESH_CONFIRM HANI_FULL_FEATURE_FROZEN_CERT_SHA; full_feature_refresh_gate; echo PASS_UNCHANGED_DEFAULT_GATE
