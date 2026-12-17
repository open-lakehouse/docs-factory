# /// script
# requires-python = ">=3.11"
# dependencies = ["docsnip"]
#
# [tool.uv.sources]
# docsnip = { path = "../../../../../tools/docsnip", editable = true }
#
# [tool.docs-factory]
# compose = "../../../../../envs/uc-local/compose.yaml"
# services = ["unitycatalog"]
# base-url-env = "UC_BASE_URL"
# env = { S3_ENDPOINT = "http://s3.uc-local.localhost:9000", S3_ACCESS_KEY_ID = "rustfs-root", S3_SECRET_ACCESS_KEY = "rustfs-root-secret", S3_ROLE_ARN = "arn:aws:iam:::role/lake" }
# verifies = "s3_compatible.sh"
# claims.cli = [
#   { journey = "credential.create", region = "create-credential", api = "uc credential create" },
#   { journey = "location.create", region = "create-location", api = "uc external_location create" },
#   { journey = "credential.update", region = "static-keys", api = "uc credential update" },
#   { journey = "location.update", region = "update-location", api = "uc external_location update" },
#   { journey = "storage.delete", region = "delete" },
# ]
# ///
"""Run s3_compatible.sh task by task and check what each command changed."""

import json
import os
import subprocess
from pathlib import Path

from docsnip.shellregions import get, run

HERE = Path(__file__).parent
SCRIPT = HERE / "s3_compatible.sh"
BASE_URL = os.environ.get("UC_BASE_URL", "http://localhost:8080/api/2.1/unity-catalog")
ENDPOINT = os.environ["S3_ENDPOINT"]


def bucket_exists() -> bool:
    env = {
        **os.environ,
        "AWS_ACCESS_KEY_ID": os.environ["S3_ACCESS_KEY_ID"],
        "AWS_SECRET_ACCESS_KEY": os.environ["S3_SECRET_ACCESS_KEY"],
        "AWS_ENDPOINT_URL_S3": ENDPOINT,
    }
    ls = subprocess.run(["aws", "s3", "ls", "s3://lake"], env=env, capture_output=True)
    return ls.returncode == 0


if __name__ == "__main__":
    if not bucket_exists():
        run(SCRIPT, "bucket")
    assert bucket_exists()
    run(SCRIPT, "prep")

    out = run(SCRIPT, "create-credential")
    assert "secret_access_key" not in out, out
    key = get(BASE_URL, "credentials/lake_storage")["s3_compatible_access_key"]
    assert key["role_arn"] == os.environ["S3_ROLE_ARN"], key

    run(SCRIPT, "create-location")
    location = get(BASE_URL, "external-locations/lake")
    assert location["endpoint"] == ENDPOINT, location
    assert location["path_style_access"] is True, location

    vended = json.loads(run(SCRIPT, "verify").splitlines()[-1])
    assert vended["aws_temp_credentials"]["session_token"], vended
    settings = vended["external_location_settings"]["s3_compatible"]
    # The region is the one the store reports for the bucket, or us-east-1.
    assert settings["endpoint"] == ENDPOINT, settings
    assert settings["region"], settings
    assert settings["path_style_access"] is True, settings

    run(SCRIPT, "static-keys")
    key = get(BASE_URL, "credentials/lake_storage")["s3_compatible_access_key"]
    # An update replaces the whole key: leaving out the role ARN removes it.
    assert not key.get("role_arn"), key

    run(SCRIPT, "update-location")
    assert get(BASE_URL, "external-locations/lake")["path_style_access"] is False

    run(SCRIPT, "delete")
    names = [
        loc["name"]
        for loc in get(BASE_URL, "external-locations?max_results=100")[
            "external_locations"
        ]
    ]
    assert "lake" not in names, names
