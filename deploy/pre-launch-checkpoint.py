#!/usr/bin/env python3
"""Validate exact tracked source and publish a private, named checkpoint without replacement."""
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import subprocess
import sys
import tarfile
import tempfile
import zipfile

SHA = re.compile(r"[0-9a-f]{40}")
SHA256 = re.compile(r"[0-9a-f]{64}")
SECRET_NAME = re.compile(r"(?:^|/)(?:\.git|private|private-db|secrets|backups)(?:/|$)|(?:\.env|\.key|\.pem|\.p12|\.pfx|\.dump|\.db|\.sqlite3?|\.gpg|credentials\.json)$", re.I)
PREFIX = "school-records/"
HISTORICAL_CHECKPOINT = "v5-pre-launch-02"
CHECKPOINT = "v5-pre-launch-03"
VERIFIABLE_CHECKPOINTS = {HISTORICAL_CHECKPOINT, CHECKPOINT}
ZIP_META = "checkpoint/manifest.json"
ZIP_FILES = "checkpoint/files.sha256.json"

def fail():
    raise SystemExit("Checkpoint integrity check failed")

def digest(path):
    h = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()

def tracked_source(commit):
    if not SHA.fullmatch(commit) or subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip() != commit:
        fail()
    tracked = {}
    for entry in subprocess.check_output(["git", "ls-tree", "-r", "-z", commit]).split(b"\0"):
        if not entry:
            continue
        meta, name = entry.split(b"\t", 1)
        mode, kind, blob = meta.decode("ascii").split(" ")
        key = name.decode("utf-8")
        if mode not in {"100644", "100755"} or kind != "blob" or not SHA.fullmatch(blob) or SECRET_NAME.search(key) or any(ord(c) < 32 or ord(c) == 127 for c in key):
            fail()
        tracked[key] = (mode, blob)
    if not tracked:
        fail()
    return tracked

def source_archive(archive, commit, report=True):
    tracked = tracked_source(commit)
    seen = set()
    with tarfile.open(archive, "r:gz") as tar:
        for member in tar:
            name = member.name
            if name == PREFIX.rstrip("/") and member.isdir():
                continue
            if not name.startswith(PREFIX):
                fail()
            key = name[len(PREFIX):]
            if not key or any(p in {"", ".", ".."} for p in key.split("/")) or PurePosixPath(key).is_absolute():
                fail()
            if member.isdir():
                if not any(x.startswith(key + "/") for x in tracked):
                    fail()
                continue
            if not member.isfile() or key in seen or key not in tracked:
                fail()
            mode, expected = tracked[key]
            if bool(member.mode & stat.S_IXUSR) != (mode == "100755"):
                fail()
            h = hashlib.sha1(b"blob " + str(member.size).encode("ascii") + b"\0")
            stream = tar.extractfile(member)
            if stream is None:
                fail()
            with stream:
                for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                    h.update(chunk)
            if h.hexdigest() != expected:
                fail()
            seen.add(key)
    if seen != set(tracked):
        fail()
    if report:
        print(len(seen))
    return tracked

def private_path(path, directory=False):
    p = Path(path)
    s = p.lstat()
    if s.st_uid != os.getuid() or (s.st_mode & 0o077):
        fail()
    if directory and not stat.S_ISDIR(s.st_mode) or not directory and not stat.S_ISREG(s.st_mode):
        fail()
    return p

def verify_checkpoint(directory, expected_commit=None):
    root = private_path(directory, directory=True)
    protected = private_path(root / "private-db", directory=True)
    if {p.name for p in root.iterdir()} != {"manifest.json", "source.tar.gz", "source.tar.gz.sha256", "private-db"}:
        fail()
    if {p.name for p in protected.iterdir()} != {"post-migration.dump", "post-migration.dump.sha256"}:
        fail()
    m = json.loads(private_path(root / "manifest.json").read_text(encoding="utf-8"))
    if (m.get("checkpoint") not in VERIFIABLE_CHECKPOINTS
        or (root.name in VERIFIABLE_CHECKPOINTS and root.name != m.get("checkpoint"))
        or not SHA.fullmatch(m.get("release_commit", ""))
        or not SHA.fullmatch(m.get("source_tree", "")) or not isinstance(m.get("files"), int)
        or m["files"] < 1 or not re.fullmatch(r"V5\.[1-9][0-9]*", m.get("release_number", ""))
        or m.get("source_scope") != "exact-public-Git-tracked-source-only"
        or m.get("database_restore_verified") is not True
        or m.get("database_scope") != "private-post-migration-before-publication"
        or not isinstance(m.get("database_tables"), int) or m["database_tables"] < 1):
        fail()
    if expected_commit is not None and (not SHA.fullmatch(expected_commit) or m.get('release_commit') != expected_commit):
        fail()
    pairs = [(root, "source.tar.gz", m.get("source_sha256", "")),
             (protected, "post-migration.dump", m.get("database_sha256", ""))]
    for folder, basename, expected in pairs:
        if not SHA256.fullmatch(expected):
            fail()
        file = private_path(folder / basename)
        checksum = private_path(folder / (basename + ".sha256"))
        if checksum.read_text(encoding="ascii") != expected + "  " + basename + "\n" or digest(file) != expected:
            fail()
    return root

def publish(pending, destination):
    pending = verify_checkpoint(pending)
    if json.loads((pending / 'manifest.json').read_text(encoding='utf-8')).get('checkpoint') != CHECKPOINT:
        fail()  # Old named checkpoints are verification-only; never create or overwrite one.
    dest = Path(destination)
    parent = private_path(dest.parent, directory=True)
    if dest.name != CHECKPOINT or dest.exists() or dest.is_symlink() or pending.stat().st_dev != parent.stat().st_dev:
        fail()
    for directory, _, files in os.walk(pending, topdown=False):
        for filename in files:
            fd = os.open(Path(directory) / filename, os.O_RDONLY | os.O_NOFOLLOW)
            try:
                os.fsync(fd)
            finally:
                os.close(fd)
        fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
    subprocess.run(["mv", "--no-clobber", "--no-target-directory", "--", str(pending), str(dest)], check=True)
    if pending.exists() or not dest.is_dir():
        fail()
    fd = os.open(parent, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def canonical_json(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2) + "\n").encode("utf-8")

def zip_info(name, executable=False):
    info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
    info.compress_type = zipfile.ZIP_DEFLATED
    info.create_system = 3
    info.external_attr = ((stat.S_IFREG | (0o755 if executable else 0o644)) << 16)
    return info

def validate_release(commit, release):
    if not re.fullmatch(r"V5\.[1-9][0-9]*", release):
        fail()
    return subprocess.check_output(["git", "rev-parse", commit + "^{tree}"], text=True).strip()

def verify_zip(archive, commit, release, report=True):
    tracked = tracked_source(commit)
    tree = validate_release(commit, release)
    expected = {PREFIX + p for p in tracked} | {ZIP_META, ZIP_FILES}
    with zipfile.ZipFile(archive) as z:
        names = [i.filename for i in z.infolist()]
        if len(names) != len(expected) or set(names) != expected or len(set(names)) != len(names):
            fail()
        if any(not stat.S_ISREG(z.getinfo(name).external_attr >> 16) for name in (ZIP_META, ZIP_FILES)):
            fail()
        manifest_bytes = z.read(ZIP_META)
        hashes_bytes = z.read(ZIP_FILES)
        manifest = json.loads(manifest_bytes)
        files = json.loads(hashes_bytes)
        if (manifest.get("checkpoint") != CHECKPOINT or manifest.get("release_commit") != commit
            or manifest.get("source_tree") != tree or manifest.get("release_number") != release
            or manifest.get("files") != len(tracked)
            or manifest.get("source_scope") != "exact-public-Git-tracked-source-only"
            or manifest.get("includes_runtime_state_files") is not False
            or manifest.get("includes_database") is not False
            or not SHA256.fullmatch(manifest.get("source_tar_sha256", ""))
            or manifest.get("file_manifest_sha256") != hashlib.sha256(hashes_bytes).hexdigest()
            or not isinstance(files, dict) or set(files) != set(tracked)):
            fail()
        for key, (mode, blob) in tracked.items():
            entry = z.getinfo(PREFIX + key)
            stored_mode = entry.external_attr >> 16
            if (entry.is_dir() or not stat.S_ISREG(stored_mode)
                or bool(stored_mode & stat.S_IXUSR) != (mode == "100755")
                or not SHA256.fullmatch(files.get(key, ""))):
                fail()
            content = hashlib.sha256()
            git_blob = hashlib.sha1(b"blob " + str(entry.file_size).encode("ascii") + b"\0")
            with z.open(entry) as stream:
                for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                    content.update(chunk)
                    git_blob.update(chunk)
            if content.hexdigest() != files[key] or git_blob.hexdigest() != blob:
                fail()
        if z.testzip() is not None:
            fail()
    if report:
        print(len(tracked))
    return len(tracked)

def portable_zip(archive, commit, release, destination):
    tracked = source_archive(archive, commit, report=False)
    tree = validate_release(commit, release)
    dest = Path(destination)
    checksum = Path(str(dest) + ".sha256")
    if ('docs/project/PRE_LAUNCH_RESTORE_AR.md' not in tracked
        or dest.exists() or dest.is_symlink() or checksum.exists() or checksum.is_symlink()
        or dest.name != 'School-Records-V5-Pre-Launch-03.zip'):
        fail()
    fd, temp_name = tempfile.mkstemp(prefix=".checkpoint-source-", suffix=".zip", dir=dest.parent)
    os.close(fd)
    temp = Path(temp_name)
    published = False
    try:
        hashes = {}
        with zipfile.ZipFile(temp, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as z:
            with tarfile.open(archive, "r:gz") as tar:
                for member in tar:
                    if not member.isfile():
                        continue
                    key = member.name[len(PREFIX):]
                    content = hashlib.sha256()
                    with tar.extractfile(member) as src, z.open(zip_info(member.name, tracked[key][0] == "100755"), "w", force_zip64=True) as dst:
                        for chunk in iter(lambda: src.read(1024 * 1024), b""):
                            content.update(chunk)
                            dst.write(chunk)
                    hashes[key] = content.hexdigest()
            hashes_bytes = canonical_json(hashes)
            z.writestr(zip_info(ZIP_FILES), hashes_bytes)
            z.writestr(zip_info(ZIP_META), canonical_json({
                "checkpoint": CHECKPOINT, "release_commit": commit, "source_tree": tree,
                "release_number": release, "files": len(tracked),
                "source_scope": "exact-public-Git-tracked-source-only",
                "source_tar_sha256": digest(archive),
                "file_manifest_sha256": hashlib.sha256(hashes_bytes).hexdigest(),
                "includes_runtime_state_files": False, "includes_database": False,
                "instructions": PREFIX + "docs/project/PRE_LAUNCH_RESTORE_AR.md"
            }))
        verify_zip(temp, commit, release, report=False)
        sha = digest(temp)
        # Atomic no-replacement publication; the source-only ZIP and checksum
        # are never copied into (or derived from) a database dump.
        os.link(temp, dest)
        published = True
        with checksum.open("x", encoding="ascii") as out:
            out.write(sha + "  " + dest.name + "\n")
        print(sha)
    except BaseException:
        # Only remove our own newly-linked file if sidecar creation did not succeed.
        if published and not checksum.exists() and dest.is_file() and os.path.samefile(temp, dest):
            dest.unlink()
        raise
    finally:
        temp.unlink(missing_ok=True)

if __name__ == "__main__":
    args = sys.argv[1:]
    if len(args) == 3 and args[0] == "source":
        source_archive(args[1], args[2])
    elif len(args) in {2, 3} and args[0] == "verify":
        verify_checkpoint(args[1], args[2] if len(args) == 3 else None)
    elif len(args) == 5 and args[0] == "zip":
        portable_zip(args[1], args[2], args[3], args[4])
    elif len(args) == 4 and args[0] == "verify-zip":
        verify_zip(args[1], args[2], args[3])
    elif len(args) == 3 and args[0] == "publish":
        publish(args[1], args[2])
    else:
        fail()
