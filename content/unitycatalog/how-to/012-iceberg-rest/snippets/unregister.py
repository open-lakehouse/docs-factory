# /// script
# requires-python = ">=3.11"
# dependencies = ["pyiceberg[pyarrow]==0.12.0", "httpx>=0.27"]
#
# [tool.docs-factory]
# compose = "../../../../../envs/uc-aws/compose.yaml"
# services = ["unitycatalog"]
# ///
"""Unregister a managed Iceberg table from Unity Catalog and keep its files.

Start the docs' local server from `uc-docs-env/uc-aws`:

    docker compose up -d --wait

Then run this script, with `_setup.py` from the same page beside it:

    AWS_ENDPOINT_URL=http://localhost:9000 AWS_ALLOW_HTTP=true uv run unregister.py
"""

import os
import sys

import _setup  # before pyiceberg, which reads its settings on import
import httpx
import pyarrow as pa
from pyiceberg.catalog import load_catalog
from pyiceberg.exceptions import NoSuchTableError

_setup.setup_retail()

catalog = load_catalog(
    "retail",
    type="rest",
    uri="http://localhost:8080/api/2.1/unity-catalog/iceberg",
    warehouse="retail",
    token="not-used",
)
schema = pa.schema([("order_id", pa.int64()), ("amount", pa.float64())])
archive = catalog.create_table("sales.orders_2025", schema=schema)
archive.append(pa.table({"order_id": [1, 2], "amount": [9.5, 20.0]}, schema=schema))
io = catalog.load_table("sales.orders_2025").io

# --8<-- [start:unregister]
iceberg = "http://localhost:8080/api/2.1/unity-catalog/iceberg/v1"
response = httpx.post(
    f"{iceberg}/catalogs/retail/namespaces/sales/tables/orders_2025/unregister",
    headers={"Authorization": "Bearer not-used"},
)
response.raise_for_status()
metadata_location = response.json()["metadata-location"]
print(metadata_location)
# --8<-- [end:unregister]
assert response.status_code == 200, response.text
assert response.json()["metadata"]["current-snapshot-id"] is not None

# The page states the table leaves the catalog, a retry gets 404, and the
# files stay in storage.
try:
    catalog.load_table("sales.orders_2025")
    raise AssertionError("the unregistered table still loads")
except NoSuchTableError:
    pass
retry = httpx.post(
    f"{iceberg}/catalogs/retail/namespaces/sales/tables/orders_2025/unregister"
)
assert retry.status_code == 404, retry.text
assert io.new_input(metadata_location).exists(), metadata_location
assert ("sales", "orders_2025") not in catalog.list_tables("sales")

# pyarrow's thread pool can deadlock in interpreter shutdown on macOS; every
# assert has passed by now, so skip the native teardown.
sys.stdout.flush()
os._exit(0)
