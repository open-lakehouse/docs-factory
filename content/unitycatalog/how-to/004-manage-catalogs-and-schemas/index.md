---
title: Manage catalogs and schemas
summary: Create, inspect, update, rename, and delete Unity Catalog catalogs and schemas with the Python SDK or the CLI.
diataxis: how-to
project: unitycatalog
references:
  - unityCatalogServer
  - lakehouse.catalog
status: ready
---

Catalogs and schemas organize every asset in
[Unity Catalog](model:unityCatalogServer). A catalog is the top level of the three-level namespace. It contains schemas, and a schema contains tables,
volumes, functions, and registered models. For how these objects relate, see
[Core concepts](../../explanation/uc-basics/index.md).

:::prerequisites
- [uv](https://docs.astral.sh/uv/getting-started/installation/), for the Python
  examples.
:::

## Set up the client

Set up the client for your interface:

:::tab[Python SDK]
Start Python with the SDK:

```bash
uv run --with unitycatalog-client==0.8.0 python -m asyncio
```

```python file=./snippets/catalogs.py start=start:connect end=end:connect
```

Create one `CatalogsApi` and one `SchemasApi` from an open client:
`async with ApiClient(config) as api: catalogs = CatalogsApi(api)`.
:::

:::tab[CLI]
```bash file=./snippets/catalogs.sh start=start:setup end=end:setup
```

The CLI connects to `http://localhost:8080` by default. Pass `--server` and
`--auth_token` to reach a different server.
:::

## Create a catalog

Give the catalog a name, plus an optional comment and key-value properties.

:::tab[Python SDK]
```python file=./snippets/catalogs.py start=start:create-catalog end=end:create-catalog
```
:::

:::tab[CLI]
```bash file=./snippets/catalogs.sh start=start:create-catalog end=end:create-catalog
```
:::

To give the catalog its own managed storage for managed tables and volumes, also
pass `storage_root` (`--storage_root` in the CLI), for example
`file:///srv/uc/retail` or `s3://amzn-s3-demo-bucket/retail`. Without it, managed objects in
this catalog need a storage root on their schema or a server-wide default.

**Required privileges:** `CREATE_CATALOG` on the metastore, or metastore
ownership. With `storage_root`, you also need `CREATE_MANAGED_STORAGE` on (or
ownership of) the external location that contains the path.

## View catalogs

List the catalogs you can see, or fetch one by name.

:::tab[Python SDK]
```python file=./snippets/catalogs.py start=start:view-catalogs end=end:view-catalogs
```
:::

:::tab[CLI]
```bash file=./snippets/catalogs.sh start=start:view-catalogs end=end:view-catalogs
```

A `list` command returns every result, requesting as many pages from the
server as it takes. `--max_results` caps the total, and `0` means no cap.
`--page_token` starts at the page a `next_page_token` from the REST API points
to. `uc user list` pages with `--start_index` and `--count` instead.
:::

**Required privileges:** to get a catalog, you need `USE_CATALOG` or `MANAGE`
on it, or ownership of it (or of the metastore). A list returns only the
catalogs you could get.

## Update a catalog

Change the comment, the properties, or the name (`new_name`).

:::tab[Python SDK]
```python file=./snippets/catalogs.py start=start:update-catalog end=end:update-catalog
```
:::

:::tab[CLI]
```bash file=./snippets/catalogs.sh start=start:update-catalog end=end:update-catalog
```
:::

:::warning
`properties` replaces the whole map, so include every key you want to keep.
Updating only the comment leaves the properties unchanged.
:::

**Required privileges:** ownership of or `MANAGE` on the catalog. A rename also
needs ownership of the catalog, or `CREATE_CATALOG` on the metastore.

## Create a schema

A schema always belongs to one catalog. Like a catalog, it accepts a comment,
properties, and an optional `storage_root`. A schema's storage root takes
precedence over its catalog's.

:::tab[Python SDK]
```python file=./snippets/catalogs.py start=start:create-schema end=end:create-schema
```
:::

:::tab[CLI]
```bash file=./snippets/catalogs.sh start=start:create-schema end=end:create-schema
```
:::

**Required privileges:** `USE_CATALOG` and `CREATE_SCHEMA` on the catalog, or
ownership of the catalog. A `storage_root` needs the same external-location
privilege as a catalog's.

## View schemas

:::tab[Python SDK]
```python file=./snippets/catalogs.py start=start:view-schemas end=end:view-schemas
```
:::

:::tab[CLI]
```bash file=./snippets/catalogs.sh start=start:view-schemas end=end:view-schemas
```
:::

**Required privileges:** `USE_CATALOG` on the catalog and `USE_SCHEMA` on the
schema, or ownership of the catalog or metastore, or `MANAGE` on the catalog.
Ownership of or `MANAGE` on the schema stands in for `USE_SCHEMA`.

## Update or rename a schema

Pass `new_name` to rename a schema. The schema keeps its contents, and its full
name changes from `retail.staging` to `retail.sales`.

:::tab[Python SDK]
```python file=./snippets/catalogs.py start=start:update-schema end=end:update-schema
```
:::

:::tab[CLI]
```bash file=./snippets/catalogs.sh start=start:update-schema end=end:update-schema
```
:::

**Required privileges:** ownership of or `MANAGE` on the catalog, or
`USE_CATALOG` plus ownership of or `MANAGE` on the schema. A rename also needs
`USE_CATALOG` plus ownership of the schema, or the privileges to create a
schema in the catalog.

## Delete a schema or catalog

The server rejects a delete while the target still contains objects. It returns
HTTP 400 with `FAILED_PRECONDITION`, and the SDK raises `BadRequestException`:

:::tab[Python SDK]
```python file=./snippets/catalogs.py start=start:delete-nonempty end=end:delete-nonempty
```
:::

:::tab[CLI]
```bash file=./snippets/catalogs.sh start=start:delete-nonempty end=end:delete-nonempty
```

The command exits non-zero, with the message
`Cannot delete catalog with schemas. Use force=true to force deletion.`
:::

Delete the contents first, starting with the innermost objects:

:::tab[Python SDK]
```python file=./snippets/catalogs.py start=start:delete-inward end=end:delete-inward
```
:::

:::tab[CLI]
```bash file=./snippets/catalogs.sh start=start:delete-inward end=end:delete-inward
```
:::

Or delete a catalog with everything in it:

:::tab[Python SDK]
```python file=./snippets/catalogs.py start=start:delete-force end=end:delete-force
```
:::

:::tab[CLI]
```bash file=./snippets/catalogs.sh start=start:delete-force end=end:delete-force
```
:::

:::danger
A forced delete removes every schema, table, volume, function, and model in the
catalog, and it can't be undone. The server also deletes the directories of
managed tables and volumes, after `server.storage-cleanup.initial-delay`
(7 days by default). External tables and volumes lose only their metadata, and
their files stay where they are.
:::

**Required privileges:** to delete a catalog, you need ownership of the catalog
or the metastore, or `MANAGE` on the catalog. To delete a schema, you need
ownership of or `MANAGE` on the schema plus `USE_CATALOG`, or ownership of or
`MANAGE` on the catalog.

## Next steps

- [Register an existing external table](../register-external-table/index.md) in
  your new schema.
- [Manage volumes](../manage-volumes/index.md) for files.
- [Use the Python client](../../tutorials/python-client/index.md) for a guided
  walkthrough of the same SDK.
