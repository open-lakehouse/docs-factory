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
# verifies = "first_catalog.sh"
# claims.cli = [
#   { journey = "table.list", region = "browse", api = "uc table list" },
#   { journey = "table.register-external", region = "create-table", api = "uc table create" },
#   { journey = "table.write-sample", region = "write-rows", api = "uc table write" },
#   { journey = "table.read", region = "read-rows", api = "uc table read" },
# ]
# ///
"""Run first_catalog.sh step by step and check what each command changed."""

import os
import subprocess
from pathlib import Path

from docsnip.shellregions import get, run

SCRIPT = Path(__file__).with_name("first_catalog.sh")
BASE_URL = os.environ.get("UC_BASE_URL", "http://localhost:8080/api/2.1/unity-catalog")


def _reset() -> None:
    """Make a rerun against the same server start from the tutorial's first step."""
    if get(BASE_URL, "catalogs/quickstart"):
        run(SCRIPT, "clean-up")
    # A forced catalog delete keeps an external table's files.
    subprocess.run(
        ["docker", "exec", "unitycatalog", "rm", "-rf", "/tmp/uc/orders"],
        check=True,
    )


def _uc(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["docker", "exec", "unitycatalog", "bin/uc", *args],
        capture_output=True,
        text=True,
    )


def _check_write_types() -> None:
    """The page lists the column types `uc table write` supports; others fail."""
    columns = "b BYTE, s SHORT, i INT, l LONG, f FLOAT, d DOUBLE, t STRING"
    for name, cols, ok in (("all_types", columns, True), ("dates", "day DATE", False)):
        created = _uc(
            "table", "create", "--full_name", f"quickstart.sales.{name}",
            "--columns", cols, "--format", "DELTA",
            "--storage_location", f"file:///tmp/uc/{name}",
        )  # fmt: skip
        assert created.returncode == 0, created.stderr
        wrote = _uc("table", "write", "--full_name", f"quickstart.sales.{name}")
        assert (wrote.returncode == 0) == ok, (name, wrote.stderr[-500:])
        if not ok:
            assert "table write does not support column day" in wrote.stderr, (
                wrote.stderr
            )
    subprocess.run(
        [
            "docker",
            "exec",
            "unitycatalog",
            "rm",
            "-rf",
            "/tmp/uc/all_types",
            "/tmp/uc/dates",
        ],
        check=True,
    )


if __name__ == "__main__":
    _reset()

    browsed = run(SCRIPT, "browse")
    for name in ('"unity"', '"unity.default"', '"numbers"'):
        assert name in browsed, name

    assert "as_int(integer)" in run(SCRIPT, "sample-rows")

    run(SCRIPT, "create-catalog")
    assert get(BASE_URL, "catalogs/quickstart")["comment"] == "My first catalog"

    run(SCRIPT, "create-schema")
    assert get(BASE_URL, "schemas/quickstart.sales")["comment"] == "Order data"

    run(SCRIPT, "create-table")
    orders = get(BASE_URL, "tables/quickstart.sales.orders")
    assert orders["table_type"] == "EXTERNAL", orders
    assert [c["name"] for c in orders["columns"]] == ["order_id", "customer", "amount"]

    assert "Table written to successfully" in run(SCRIPT, "write-rows")

    rows = run(SCRIPT, "read-rows")
    for header in ("order_id(integer)", "customer(string)", "amount(double)"):
        assert header in rows, rows

    _check_write_types()

    run(SCRIPT, "clean-up")
    assert get(BASE_URL, "catalogs/quickstart") is None
