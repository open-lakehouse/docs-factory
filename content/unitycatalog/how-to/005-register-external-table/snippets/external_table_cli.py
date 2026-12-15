# /// script
# requires-python = ">=3.11"
# dependencies = ["docsnip", "deltalake==1.6.6", "pyarrow>=18"]
#
# [tool.uv.sources]
# docsnip = { path = "../../../../../tools/docsnip", editable = true }
#
# [tool.docs-factory]
# compose = "../../../../../envs/unitycatalog/compose.yaml"
# services = ["unitycatalog"]
# base-url-env = "UC_BASE_URL"
# verifies = "external_table.sh"
# claims.cli = [
#   { journey = "table.register-external", region = "register", api = "uc table create" },
#   { journey = "table.describe", region = "view", api = "uc table get" },
#   { journey = "table.read", region = "read", api = "uc table read" },
#   { journey = "table.drop", region = "drop", api = "uc table delete" },
# ]
# ///
"""Run external_table.sh task by task and check what each command changed."""

import os
import shutil
import subprocess
import sys
from pathlib import Path

import pyarrow as pa
from deltalake import DeltaTable, write_deltalake
from docsnip.shellregions import get, run

SCRIPT = Path(__file__).with_name("external_table.sh")
BASE_URL = os.environ.get("UC_BASE_URL", "http://localhost:8080/api/2.1/unity-catalog")
ROOT = Path(os.environ.get("UC_DOCS_ROOT", "/tmp/uc-docs"))


def _check_decimal_columns() -> None:
    """The page states the CLI takes DECIMAL(p,s), and a bare DECIMAL is DECIMAL(10,0)."""
    created = subprocess.run(
        [
            "docker", "exec", "unitycatalog", "bin/uc", "table", "create",
            "--full_name", "retail.sales.prices",
            "--columns", "price DECIMAL(12,2), units DECIMAL",
            "--format", "DELTA",
            "--storage_location", "file:///tmp/uc/prices",
        ],
        capture_output=True,
        text=True,
    )  # fmt: skip
    assert created.returncode == 0, created.stderr
    columns = get(BASE_URL, "tables/retail.sales.prices")["columns"]
    got = [(c["type_text"], c["type_precision"], c["type_scale"]) for c in columns]
    assert got == [("decimal(12,2)", 12, 2), ("decimal(10,0)", 10, 0)], got
    subprocess.run(
        ["docker", "exec", "unitycatalog", "rm", "-rf", "/tmp/uc/prices"], check=True
    )


if __name__ == "__main__":
    location = ROOT / "orders"
    shutil.rmtree(location, ignore_errors=True)
    write_deltalake(
        str(location),
        pa.table(
            {
                "order_id": pa.array([1, 2, 3], pa.int64()),
                "customer": ["ada", "grace", "linus"],
                "amount": [9.5, 20.0, 3.25],
            }
        ),
    )
    log_before = sorted(p.name for p in (location / "_delta_log").iterdir())

    run(SCRIPT, "prep")
    run(SCRIPT, "register")
    table = get(BASE_URL, "tables/retail.sales.orders")
    assert table["table_type"] == "EXTERNAL", table
    assert table["storage_location"] == f"file://{location}", table
    # Registering an existing table must not rewrite its Delta log.
    assert sorted(p.name for p in (location / "_delta_log").iterdir()) == log_before

    assert "order_id" in run(SCRIPT, "view")
    out = run(SCRIPT, "read")
    assert "grace" in out and "20.0" in out, out

    _check_decimal_columns()

    run(SCRIPT, "drop")
    assert get(BASE_URL, "tables/retail.sales.orders") is None
    assert DeltaTable(str(location)).to_pyarrow_table().num_rows == 3
    # pyarrow's thread pool can deadlock in interpreter shutdown on macOS; every
    # assert has passed by now, so skip the native teardown.
    sys.stdout.flush()
    os._exit(0)
