# /// script
# requires-python = ">=3.11"
# dependencies = ["docsnip"]
#
# [tool.uv.sources]
# docsnip = { path = "../../../../../tools/docsnip", editable = true }
#
# [tool.docs-factory]
# compose = "../../../../../envs/unitycatalog/compose.yaml"
# services = ["unitycatalog"]
# base-url-env = "UC_BASE_URL"
# verifies = "catalogs.sh"
# claims.cli = [
#   { journey = "catalog.create", region = "create-catalog", api = "uc catalog create" },
#   { journey = "catalog.list", region = "view-catalogs", api = "uc catalog list" },
#   { journey = "catalog.update", region = "update-catalog", api = "uc catalog update" },
#   { journey = "schema.create", region = "create-schema", api = "uc schema create" },
#   { journey = "schema.list", region = "view-schemas", api = "uc schema list" },
#   { journey = "schema.update", region = "update-schema", api = "uc schema update" },
#   { journey = "schema.delete", region = "delete-inward", api = "uc schema delete" },
#   { journey = "catalog.delete", region = "delete-force", api = "uc catalog delete --force" },
# ]
# ///
"""Run catalogs.sh task by task and check what each command changed."""

import json
import os
import subprocess
import urllib.request
from pathlib import Path

from docsnip.shellregions import get, run

SCRIPT = Path(__file__).with_name("catalogs.sh")
BASE_URL = os.environ.get("UC_BASE_URL", "http://localhost:8080/api/2.1/unity-catalog")


def _uc_json(*args: str) -> list:
    out = subprocess.run(
        ["docker", "exec", "unitycatalog", "bin/uc", *args, "--output", "json"],
        check=True,
        capture_output=True,
        text=True,
    ).stdout
    return json.loads(out)


def _call(method: str, path: str, body: dict | None = None) -> None:
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(
        f"{BASE_URL}/{path}",
        data=data,
        method=method,
        headers={"Content-Type": "application/json"},
    )
    urllib.request.urlopen(request).close()


def _check_list_pages() -> None:
    """The page states list commands return every result and --max_results caps them.

    The server returns at most 100 catalogs per page, so 101 more than fill one.
    """
    names = [f"page_check_{i:03}" for i in range(101)]
    try:
        for name in names:
            _call("POST", "catalogs", {"name": name})
        listed = {c["name"] for c in _uc_json("catalog", "list")}
        assert set(names) <= listed, len(listed)
        assert len(_uc_json("catalog", "list", "--max_results", "1")) == 1
        assert len(_uc_json("catalog", "list", "--max_results", "0")) == len(listed)
    finally:
        for name in names:
            if get(BASE_URL, f"catalogs/{name}"):
                _call("DELETE", f"catalogs/{name}?force=true")


if __name__ == "__main__":
    if get(BASE_URL, "catalogs/retail"):
        run(SCRIPT, "delete-force")

    run(SCRIPT, "create-catalog")
    assert get(BASE_URL, "catalogs/retail")["properties"] == {
        "owner_team": "retail-analytics"
    }

    assert "Order and customer data" in run(SCRIPT, "view-catalogs")

    run(SCRIPT, "update-catalog")
    retail = get(BASE_URL, "catalogs/retail")
    assert retail["comment"] == "Curated retail data", retail
    assert retail["properties"] == {"owner_team": "retail-analytics", "tier": "gold"}, (
        retail
    )

    run(SCRIPT, "create-schema")
    assert "Raw order extracts" in run(SCRIPT, "view-schemas")

    run(SCRIPT, "update-schema")
    assert get(BASE_URL, "schemas/retail.staging") is None
    assert get(BASE_URL, "schemas/retail.sales")["comment"] == "Cleaned order data"

    assert "Cannot delete catalog with schemas" in run(
        SCRIPT, "delete-nonempty", expect_failure=True
    )

    run(SCRIPT, "delete-inward")
    assert get(BASE_URL, "catalogs/retail") is None

    run(SCRIPT, "create-catalog")
    run(SCRIPT, "create-schema")
    run(SCRIPT, "delete-force")
    assert get(BASE_URL, "catalogs/retail") is None

    _check_list_pages()
