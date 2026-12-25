#!/usr/bin/env python3
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile
import unittest

HELPER = Path(__file__).resolve().parents[1] / "deploy" / "pre-launch-checkpoint.py"

class CheckpointFixture(unittest.TestCase):
    def setUp(self):
        self.old_umask = os.umask(0o077)
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.repo = self.root / "repo"
        self.repo.mkdir()
        self.git("init", "-q")
        self.git("config", "user.name", "Fixture")
        self.git("config", "user.email", "fixture@example.invalid")
        (self.repo / "source").mkdir()
        (self.repo / "source" / "ملف.txt").write_text("Synthetic source\n")
        (self.repo / "run.sh").write_text("#!/bin/sh\n")
        (self.repo / "run.sh").chmod(0o700)
        self.git("add", ".")
        self.git("commit", "-qm", "Synthetic source")
        self.sha = self.git("rev-parse", "HEAD").strip()
        self.archive = self.root / "source.tar.gz"
        self.git("archive", "--format=tar.gz", "--prefix=school-records/", "-o", str(self.archive), self.sha)
        # Private untracked state must never appear in a portable archive.
        (self.repo / ".env").write_text("synthetic nontracked password\n")

    def tearDown(self):
        self.tmp.cleanup()
        os.umask(self.old_umask)

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.repo, text=True)

    def invoke(self, *args, good=True):
        p = subprocess.run(["python3", str(HELPER), *map(str, args)], cwd=self.repo, text=True, capture_output=True)
        if good:
            self.assertEqual(p.returncode, 0, p.stderr)
        else:
            self.assertNotEqual(p.returncode, 0)
        return p.stdout.strip()

    def fixture(self, name):
        path = self.root / name
        path.mkdir()
        (path / "private-db").mkdir()
        shutil.copyfile(self.archive, path / "source.tar.gz")
        (path / "private-db" / "post-migration.dump").write_bytes(b"synthetic private only")
        hashes = {}
        for folder, filename in [(path, "source.tar.gz"), (path / "private-db", "post-migration.dump")]:
            digest = hashlib.sha256((folder / filename).read_bytes()).hexdigest()
            (folder / (filename + ".sha256")).write_text(digest + "  " + filename + "\n")
            hashes[filename] = digest
        (path / "manifest.json").write_text(json.dumps({
            "checkpoint": "v5-pre-launch-02",
            "release_commit": self.sha, "source_tree": self.git("rev-parse", "HEAD^{tree}").strip(),
            "release_number": "V5.36", "files": 2,
            "source_scope": "exact-public-Git-tracked-source-only",
            "source_sha256": hashes["source.tar.gz"],
            "database_scope": "private-post-migration-before-publication",
            "database_tables": 42, "database_restore_verified": True,
            "database_sha256": hashes["post-migration.dump"],
        }))
        return path

    def test_exact_source_and_untracked_state_excluded(self):
        self.assertEqual(self.invoke("source", self.archive, self.sha), "2")
        with tarfile.open(self.archive) as archive:
            self.assertNotIn("school-records/.env", archive.getnames())
            self.assertNotIn("school-records/.git", archive.getnames())
        self.invoke("source", self.archive, "0"*40, good=False)

    def test_tampered_source_missing_or_private_path_rejected(self):
        tampered = self.root / "tampered.tar.gz"
        with tarfile.open(tampered, "w:gz") as archive:
            archive.add(self.repo / "source", arcname="school-records/source")
            archive.add(self.repo / ".env", arcname="school-records/.env")
        self.invoke("source", tampered, self.sha, good=False)
        self.git("add", ".env")
        self.git("commit", "-qm", "Synthetic tracked secret")
        sha = self.git("rev-parse", "HEAD").strip()
        self.git("archive", "--format=tar.gz", "--prefix=school-records/", "-o", str(tampered), sha)
        self.invoke("source", tampered, sha, good=False)

    def test_private_checkpoint_is_immutable_and_verified(self):
        pending = self.fixture("pending")
        self.invoke("verify", pending)
        destination = self.root / "v5-pre-launch-02"
        self.invoke("publish", pending, destination)
        self.assertFalse(pending.exists())
        manifest = (destination / "manifest.json").read_bytes()
        second = self.fixture("second")
        self.invoke("publish", second, destination, good=False)
        self.assertTrue(second.exists())
        self.assertEqual((destination / "manifest.json").read_bytes(), manifest)
        self.invoke("verify", destination)
        (destination / "private-db" / "post-migration.dump").chmod(0o644)
        self.invoke("verify", destination, good=False)
        (destination / "private-db" / "post-migration.dump").chmod(0o600)
        (destination / "private-db" / "post-migration.dump").write_bytes(b"tampered")
        self.invoke("verify", destination, good=False)

if __name__ == "__main__":
    unittest.main()
