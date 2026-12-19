"""Exercise the exact private TTY preparer using disposable CI credentials only."""
import os, pathlib, re, secrets, selectors, subprocess, sys, time
assert os.environ.get("GITHUB_ACTIONS") == "true"
assert os.environ.get("CI") == "true"
sha = os.environ["GITHUB_SHA"]
assert re.fullmatch(r"[0-9a-f]{40}", sha)
runner = pathlib.Path(os.environ["RUNNER_TEMP"]).resolve()
fixture = runner / "hani-owner-fixture-password"
assert not fixture.exists()
password = secrets.token_hex(24).encode()
fd = os.open(fixture, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
with os.fdopen(fd, "wb") as f:
    f.write(password)
env = dict(os.environ, HANI_OWNER_PREPARE_CONFIRM="PREPARE_EXCLUSIVE_SYNTHETIC_OWNER", HANI_OWNER_TEMPORARY="1")
proc = subprocess.Popen(["script", "-qefc", f"bash deploy/mrfqy-owner-prepare.sh {sha}", "/dev/null"],
                        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=env)
assert proc.stdin and proc.stdout
prompts = [
    (b"Choose your exclusive owner account ID", b"owner-ci-fixture"),
    (b"Choose your NEW owner password", password),
    (b"Confirm NEW owner password", password),
]
selector = selectors.DefaultSelector()
selector.register(proc.stdout, selectors.EVENT_READ)
log = bytearray()
index = 0
offset = 0
deadline = time.monotonic() + 240
try:
    while time.monotonic() < deadline:
        if not selector.select(timeout=2):
            if proc.poll() is not None:
                break
            continue
        chunk = os.read(proc.stdout.fileno(), 65536)
        if not chunk:
            break
        log.extend(chunk)
        if len(log) > 1024 * 1024:
            raise RuntimeError("excess rehearsal output")
        if index < len(prompts):
            marker, answer = prompts[index]
            pos = log.find(marker, offset)
            # Wait for the complete prompt including its trailing colon.
            end = log.find(b": ", pos+len(marker)) if pos >= 0 else -1
            if end >= 0:
                # The terminal password prompt is emitted just after echo is disabled by read -s.
                time.sleep(.1)
                proc.stdin.write(answer + b"\n")
                proc.stdin.flush()
                offset = end + 2
                index += 1
    if proc.poll() is None:
        proc.wait(timeout=10)
finally:
    if proc.poll() is None:
        proc.kill()
        proc.wait()
    # Never print fixture credentials even on a script failure.
    print(bytes(log).replace(password, b"[REDACTED]").decode("utf-8", errors="replace"))
assert index == 3 and proc.returncode == 0
for marker in (b"HANI_OWNER_BACKUP_RESTORE_REHEARSAL_OK", b"HANI_OWNER_ORIGINAL_ROWS_PRESERVED", b"HANI_OWNER_PRIVATE_PREPARE_OK"):
    assert marker in log, "missing owner preparation marker"
