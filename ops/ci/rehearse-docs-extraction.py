"""Rehearse the public documentation seed against the approved Finance Lab revision."""
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile

SOURCE = "e06fc91da968bedb02d11a0ac1b9193c89998a7e"
REPO = "https://github.com/finance-lab-project/finance-lab"
DOC = "docs/repository-boundaries.md"
LICENSE = "LICENSE"
RETAINED = "docs/archive-retention.md"
BLOBS = {DOC: "8200431d47d00cf8b2e1892422fbf0325073fdae",
         LICENSE: "41f01ded5e8bee39a2b3d2ee3eb85fa6daf92790"}
LINK = re.compile(r"\]\(([^)#]+)(?:#[^)]*)?\)")


def git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), *args])


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(content):
    return hashlib.sha256(content).hexdigest()


def missing_links(root):
    links = LINK.findall((root / DOC).read_text())
    return [link for link in links if "://" not in link
            and not ((root / DOC).parent / link).is_file()]


def rehearse(source, result):
    original = {}
    for path, blob in BLOBS.items():
        require(git(source, "rev-parse", SOURCE + ":" + path).decode().strip() == blob,
                "Source blob mismatch: " + path)
        original[path] = git(source, "show", SOURCE + ":" + path)
    git(source, "cat-file", "-e", SOURCE + ":" + RETAINED)
    retained_url = f"{REPO}/blob/{SOURCE}/{RETAINED}"

    with tempfile.TemporaryDirectory() as work:
        candidate = Path(work) / "docs"
        candidate.mkdir()
        git(candidate, "init", "-q", "-b", "main")
        for path, content in original.items():
            target = candidate / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(content)
        broken = missing_links(candidate)
        require(broken == ["archive-retention.md"], "Unexpected local link inventory")
        before = original[DOC]
        old_link = b"](archive-retention.md)"
        require(before.count(old_link) == 1, "Expected one cross-repository link")
        (candidate / DOC).write_bytes(before.replace(old_link, f"]({retained_url})".encode()))
        require(not missing_links(candidate), "Seed contains a broken local link")
        git(candidate, "add", "--", DOC, LICENSE)
        git(candidate, "-c", "user.name=Finance Lab rehearsal", "-c",
            "user.email=rehearsal@example.invalid", "commit", "-qm",
            "Rehearse the public docs seed from " + SOURCE)
        checkout = Path(work) / "consumer"
        git(candidate, "clone", "--quiet", "--no-local", str(candidate), str(checkout))
        files = git(checkout, "ls-files").decode().splitlines()
        require(set(files) == set(BLOBS), "Unexpected candidate content")
        require((checkout / LICENSE).read_bytes() == original[LICENSE], "License changed")
        doc = (checkout / DOC).read_bytes()
        require(doc.replace(retained_url.encode(), b"archive-retention.md") == before,
                "Unexpected edit to architecture decision")
        require(not missing_links(checkout), "Broken link in clean clone")
        expected = digest(doc)
        def resolve():
            try:
                data = (checkout / DOC).read_bytes()
            except FileNotFoundError:
                data = None
            if data is not None and digest(data) == expected:
                return "candidate", data
            return "source", git(source, "show", SOURCE + ":" + DOC)
        require(resolve() == ("candidate", doc), "Valid candidate rejected")
        (checkout / DOC).write_bytes(doc + b"\nchanged\n")
        require(resolve() == ("source", before), "Pinned source fallback failed")
        (checkout / DOC).unlink()
        require(resolve() == ("source", before), "Missing candidate fallback failed")
        receipt = {"source_repository": REPO, "source_revision": SOURCE,
                   "source_blobs": BLOBS, "candidate_tree": git(checkout, "rev-parse",
                   "HEAD^{tree}").decode().strip(), "candidate_files": files,
                   "candidate_document_sha256": expected,
                   "relative_links_requiring_rewrite": broken,
                   "retained_target": retained_url,
                   "clean_clone": "passed", "altered_document": "rejected",
                   "missing_document": "recovered",
                   "fallback": "original document at pinned source revision"}
        result.write_text(json.dumps(receipt, indent=2) + "\n")
        print(result.read_text())


if __name__ == "__main__":
    rehearse(Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve())
