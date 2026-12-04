import base64
import hashlib
import json
import unittest

from verify_handoff_inputs import InputError, REPOSITORY, verify


BASE = "1" * 40
DESIGN = "2" * 40
STAGING = "3" * 40


class HandoffTest(unittest.TestCase):
    def setUp(self):
        self.api = {}
        self.heads = [BASE, BASE]
        self.manifest = {
            "version": 1, "repository": REPOSITORY, "base_branch": "main", "base_commit": BASE,
            "issue": f"https://github.com/{REPOSITORY}/issues/235",
            "handoff": f"https://github.com/{REPOSITORY}/issues/235#issuecomment-123",
            "inputs": [{"revision": BASE, "paths": ["AGENTS.md"]},
                       {"revision": DESIGN, "paths": ["design/example.png"]}],
        }
        self.add_file(BASE, "AGENTS.md", b"Rules\n")
        self.design_blob = self.add_file(DESIGN, "design/example.png", b"\x00\xff\x01")

    def add_file(self, commit, path, data):
        oid = hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest()
        self.api[f"git/blobs/{oid}"] = {"encoding": "base64", "sha": oid,
                                       "content": base64.b64encode(data).decode()}
        tree = self.api.setdefault(f"git/trees/{commit}?recursive=1", {"truncated": False, "tree": []})
        tree["tree"] = [entry for entry in tree["tree"] if entry["path"] != path]
        tree["tree"].append({"path": path, "sha": oid, "type": "blob", "mode": "100644"})
        return oid

    def run_check(self):
        self.add_file(STAGING, "ops/agents/fixtures/issue-235.handoff.json",
                      json.dumps(self.manifest).encode())

        def get(path):
            if path == "git/ref/heads/main":
                return {"object": {"sha": self.heads.pop(0)}}
            return self.api[path]

        return verify(235, STAGING, get)

    def test_exact_inputs_and_replay(self):
        receipt = self.run_check()
        self.heads = [BASE, BASE]
        self.assertEqual(self.run_check(), receipt)
        self.assertEqual(receipt["inputs"][1], {"revision": DESIGN, "path": "design/example.png",
                                                "blob": self.design_blob, "bytes": 3})

    def test_stale_at_start(self):
        self.heads = [DESIGN]
        with self.assertRaisesRegex(InputError, "Stale handoff"):
            self.run_check()

    def test_base_changes_during_read(self):
        self.heads = [BASE, DESIGN]
        with self.assertRaisesRegex(InputError, "Stale handoff"):
            self.run_check()

    def test_file_exists_only_at_design_revision(self):
        self.manifest["inputs"][1]["revision"] = BASE
        with self.assertRaisesRegex(InputError, "Missing regular file"):
            self.run_check()

    def test_mutable_revision(self):
        self.manifest["inputs"][1]["revision"] = "main"
        with self.assertRaisesRegex(InputError, "immutable"):
            self.run_check()

    def test_corrupted_blob(self):
        self.api[f"git/blobs/{self.design_blob}"]["content"] = base64.b64encode(b"changed").decode()
        with self.assertRaisesRegex(InputError, "does not match"):
            self.run_check()

    def test_wrong_issue(self):
        self.manifest["issue"] = f"https://github.com/{REPOSITORY}/issues/241"
        with self.assertRaisesRegex(InputError, "does not match"):
            self.run_check()

    def test_incomplete_tree(self):
        self.api[f"git/trees/{DESIGN}?recursive=1"]["truncated"] = True
        with self.assertRaisesRegex(InputError, "Incomplete tree"):
            self.run_check()

    def test_handoff_on_different_issue(self):
        self.manifest["handoff"] = f"https://github.com/{REPOSITORY}/issues/241#issuecomment-123"
        with self.assertRaisesRegex(InputError, "comment on the staged issue"):
            self.run_check()

    def test_duplicate_path(self):
        self.manifest["inputs"][0]["paths"].append("AGENTS.md")
        with self.assertRaisesRegex(InputError, "Duplicate input"):
            self.run_check()
