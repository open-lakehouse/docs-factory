#!/usr/bin/env python3
"""Recreate a local commit on a remote branch through the GitHub API, signed.

uc-website requires signed commits, and a commit made locally and pushed with
a GitHub App token is unsigned. createCommitOnBranch builds the commit on
GitHub, which signs it, so the sync (.github/workflows/uc-docs-sync.yml)
commits locally only to know what changed, and this script replays that
change onto the remote branch.

    push-signed-commit.py OWNER/REPO BRANCH [COMMIT]

The branch is reset to COMMIT's parent (created if missing), then COMMIT's
changes are committed onto it, in more than one commit if the files are too
large for one request. COMMIT defaults to HEAD. Needs GH_TOKEN with
contents: write. Regular files only: the API can't set modes or symlinks.
"""

from __future__ import annotations

import base64
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request

API = os.environ.get("GITHUB_API_URL", "https://api.github.com")
# Base64 bytes per createCommitOnBranch request, well under the API's limit.
MAX_BATCH_BYTES = 20 * 1024 * 1024


def git(*args: str) -> bytes:
    return subprocess.run(["git", *args], check=True, capture_output=True).stdout


def request(method: str, path: str, body: dict | None = None) -> dict:
    req = urllib.request.Request(
        API + path,
        data=None if body is None else json.dumps(body).encode(),
        method=method,
        headers={
            "Authorization": f"Bearer {os.environ['GH_TOKEN']}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        },
    )
    with urllib.request.urlopen(req) as resp:
        return json.load(resp)


def reset_branch(repo: str, branch: str, sha: str) -> None:
    try:
        request(
            "PATCH",
            f"/repos/{repo}/git/refs/heads/{branch}",
            {"sha": sha, "force": True},
        )
    except urllib.error.HTTPError as err:
        if err.code != 422:  # 422: the branch doesn't exist yet
            raise
        request(
            "POST",
            f"/repos/{repo}/git/refs",
            {"ref": f"refs/heads/{branch}", "sha": sha},
        )


def file_changes(commit: str) -> tuple[list[dict], list[dict]]:
    """Additions (with contents) and deletions between COMMIT^ and COMMIT."""
    additions, deletions = [], []
    out = git("diff", "--name-status", "--no-renames", "-z", f"{commit}^", commit)
    fields = out.decode().split("\0")[:-1]
    for status, path in zip(fields[::2], fields[1::2], strict=True):
        if status == "D":
            deletions.append({"path": path})
        else:
            if git("ls-tree", commit, "--", path).split()[0] != b"100644":
                sys.exit(f"{path}: only regular files can be committed through the API")
            contents = base64.b64encode(git("show", f"{commit}:{path}")).decode()
            additions.append({"path": path, "contents": contents})
    return additions, deletions


def batches(additions: list[dict], deletions: list[dict]):
    """Split the change into requests of at most MAX_BATCH_BYTES of contents."""
    batch, size = {"additions": [], "deletions": deletions}, 0
    for addition in additions:
        if batch["additions"] and size + len(addition["contents"]) > MAX_BATCH_BYTES:
            yield batch
            batch, size = {"additions": [], "deletions": []}, 0
        batch["additions"].append(addition)
        size += len(addition["contents"])
    yield batch


MUTATION = """
mutation($input: CreateCommitOnBranchInput!) {
  createCommitOnBranch(input: $input) { commit { oid } }
}
"""


def main() -> None:
    repo, branch = sys.argv[1], sys.argv[2]
    commit = sys.argv[3] if len(sys.argv) > 3 else "HEAD"
    head = git("rev-parse", f"{commit}^").decode().strip()
    headline, _, body = git("log", "-1", "--format=%B", commit).decode().partition("\n")
    additions, deletions = file_changes(commit)

    reset_branch(repo, branch, head)
    for batch in batches(additions, deletions):
        result = request(
            "POST",
            "/graphql",
            {
                "query": MUTATION,
                "variables": {
                    "input": {
                        "branch": {
                            "repositoryNameWithOwner": repo,
                            "branchName": branch,
                        },
                        "expectedHeadOid": head,
                        "message": {"headline": headline, "body": body.strip()},
                        "fileChanges": batch,
                    }
                },
            },
        )
        if result.get("errors"):
            sys.exit(f"createCommitOnBranch failed: {result['errors']}")
        head = result["data"]["createCommitOnBranch"]["commit"]["oid"]
    print(head)


if __name__ == "__main__":
    main()
