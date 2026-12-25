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

SHA = re.compile(r"[0-9a-f]{40}")
SHA256 = re.compile(r"[0-9a-f]{64}")
SECRET_NAME = re.compile(r"(?:^|/)(?:\.git|private|secrets|backups)(?:/|$)|(?:\.env|\.key|\.pem|\.p12|\.pfx|\.dump|\.db|\.sqlite3?|\.gpg|credentials\.json)$", re.I)
PREFIX = "school-records/"
CHECKPOINT = "v5-pre-launch-02"

def fail():
    raise SystemExit("Checkpoint integrity check failed")

def digest(path):
    h = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()

def source_archive(archive, commit):
    if not SHA.fullmatch(commit) or subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip() != commit:
        fail()
    tracked = {}
    for entry in subprocess.check_output(["git", "ls-tree", "-r", "-z", commit]).split(b"\0"):
        if not entry:
            continue
        meta, name = entry.split(b"\t", 1)
        mode, kind, blob = meta.decode("ascii").split(" ")
        key = name.decode("utf-8")
        if mode not in {"100644", "100755"} or kind != "blob" or not SHA.fullmatch(blob) or SECRET_NAME.search(key):
            fail()
        tracked[key] = (mode, blob)
    if not tracked:
        fail()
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
    print(len(seen))

def private_path(path, directory=False):
    p = Path(path)
    s = p.lstat()
    if s.st_uid != os.getuid() or (s.st_mode & 0o077):
        fail()
    if directory and not stat.S_ISDIR(s.st_mode) or not directory and not stat.S_ISREG(s.st_mode):
        fail()
    return p

def verify_checkpoint(directory):
    root = private_path(directory, directory=True)
    protected = private_path(root / "private-db", directory=True)
    if {p.name for p in root.iterdir()} != {"manifest.json", "source.tar.gz", "source.tar.gz.sha256", "private-db"}:
        fail()
    if {p.name for p in protected.iterdir()} != {"post-migration.dump", "post-migration.dump.sha256"}:
        fail()
    m = json.loads(private_path(root / "manifest.json").read_text(encoding="utf-8"))
    if (m.get("checkpoint") != CHECKPOINT or not SHA.fullmatch(m.get("release_commit", ""))
        or not SHA.fullmatch(m.get("source_tree", "")) or not isinstance(m.get("files"), int)
        or m["files"] < 1 or not re.fullmatch(r"V5\.[1-9][0-9]*", m.get("release_number", ""))
        or m.get("source_scope") != "exact-public-Git-tracked-source-only"
        or m.get("database_restore_verified") is not True
        or m.get("database_scope") != "private-post-migration-before-publication"
        or not isinstance(m.get("database_tables"), int) or m["database_tables"] < 1):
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

if __name__ == "__main__":
    args = sys.argv[1:]
    if len(args) == 3 and args[0] == "source":
        source_archive(args[1], args[2])
    elif len(args) == 2 and args[0] == "verify":
        verify_checkpoint(args[1])
    elif len(args) == 3 and args[0] == "publish":
        publish(args[1], args[2])
    else:
        fail()
