"""Check the pinned Git inputs of a version 1 Finance Lab handoff. Writes JSON to stdout."""

import argparse
import base64
import hashlib
import json
import os
import re
import sys
from urllib.error import URLError
from urllib.request import Request, urlopen


REPOSITORY = "finance-lab-project/finance-lab"
API_ROOT = f"https://api.github.com/repos/{REPOSITORY}"


class InputError(ValueError):
    """The staged inputs cannot be verified."""


def github_get(path):
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "finance-lab-handoff-preflight"}
    token = os.environ.get("GITHUB_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    request = Request(f"{API_ROOT}/{path}", headers=headers)
    with urlopen(request, timeout=30) as response:
        return json.load(response)


def full_sha(value):
    if not isinstance(value, str) or not re.fullmatch(r"[a-f0-9]{40}", value):
        raise InputError("Expected a full immutable Git SHA")
    return value


def verify(issue, manifest_commit, get=github_get):
    trees = {}
    files = {}

    def pinned_file(commit, path):
        full_sha(commit)
        if commit not in trees:
            tree = get(f"git/trees/{commit}?recursive=1")
            if tree["truncated"]:
                raise InputError(f"Incomplete tree at {commit}")
            trees[commit] = {entry["path"]: entry for entry in tree["tree"]}
        entry = trees[commit].get(path)
        if not entry or entry["type"] != "blob" or entry["mode"] not in ("100644", "100755"):
            raise InputError(f"Missing regular file at {commit}: {path}")
        oid = full_sha(entry["sha"])
        if oid not in files:
            blob = get(f"git/blobs/{oid}")
            if blob["encoding"] != "base64" or blob["sha"] != oid:
                raise InputError(f"Unexpected Git blob for {path}")
            data = base64.b64decode("".join(blob["content"].split()), validate=True)
            actual = hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest()
            if actual != oid:
                raise InputError(f"Content does not match Git blob for {path}")
            files[oid] = data
        return oid, files[oid]

    manifest_path = f"ops/agents/fixtures/issue-{issue}.handoff.json"
    manifest_oid, raw = pinned_file(manifest_commit, manifest_path)
    manifest = json.loads(raw)
    issue_url = f"https://github.com/{REPOSITORY}/issues/{issue}"
    if (type(manifest["version"]) is not int or manifest["version"] != 1
            or manifest["repository"] != REPOSITORY or manifest["base_branch"] != "main"
            or manifest["issue"] != issue_url):
        raise InputError("Manifest version, repository, issue or base branch does not match")
    handoff = manifest["handoff"]
    if not re.fullmatch(re.escape(issue_url) + r"#issuecomment-[1-9][0-9]*", handoff):
        raise InputError("Handoff must link to a comment on the staged issue")
    base = full_sha(manifest["base_commit"])

    def check_base():
        current = full_sha(get("git/ref/heads/main")["object"]["sha"])
        if current != base:
            raise InputError(f"Stale handoff: expected main at {base}, observed {current}")

    check_base()
    inputs = []
    seen = set()
    for group in manifest["inputs"]:
        commit = full_sha(group["revision"])
        if not isinstance(group["paths"], list) or not group["paths"]:
            raise InputError("Expected a non-empty list of pinned file paths")
        for path in group["paths"]:
            if (commit, path) in seen:
                raise InputError(f"Duplicate input at {commit}: {path}")
            oid, data = pinned_file(commit, path)
            inputs.append({"revision": commit, "path": path, "blob": oid, "bytes": len(data)})
            seen.add((commit, path))
    if not inputs:
        raise InputError("Empty input list")
    check_base()
    return {"issue": issue_url, "handoff": handoff, "base_commit": base, "manifest_commit": manifest_commit,
            "manifest_blob": manifest_oid, "inputs": inputs}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("issue", type=int)
    parser.add_argument("manifest_commit", help="Full commit SHA from the trusted handoff")
    args = parser.parse_args()
    try:
        receipt = verify(args.issue, args.manifest_commit)
    except (ValueError, KeyError, TypeError, URLError, TimeoutError) as error:
        sys.exit(f"Input verification failed: {error}")
    print(json.dumps(receipt, sort_keys=True, indent=2))


if __name__ == "__main__":
    main()
