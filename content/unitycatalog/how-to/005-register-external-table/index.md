---
title: Register external Delta table
summary: Register a Delta table that already exists in storage as an external table in Unity Catalog, inspect and read it, and drop it without losing data.
diataxis: how-to
project: unitycatalog
references:
  - unityCatalogServer
  - deltaSpec
status: ready
---

Registering a [Delta](model:deltaSpec) table that already exists in storage as
an *external table* gives it a governed name in
[Unity Catalog](model:unityCatalogServer), so that every engine can find it as
`catalog.schema.table`. An external table is a catalog entry
that records a table's name, columns, format, and storage location. The data
stays where it is, owned by whatever process writes it. Unity Catalog never
moves or rewrites the files.

To let Unity Catalog allocate storage and coordinate writes, use a
[managed table](../../tutorials/managed-delta-table/index.md) instead. For the
difference, see
[External tables and catalog-managed Delta tables](../../explanation/external-and-managed-tables/index.md).

:::prerequisites
- A schema, such as `retail.sales`:
  [Manage catalogs and schemas](../manage-catalogs-and-schemas/index.md).
- A Delta table the server can reach, such as one under the local server's
  [`UC_DOCS_ROOT`](../run-local-server/index.md#share-a-folder-with-the-server).
- [uv](https://docs.astral.sh/uv/getting-started/installation/), for the Python
  examples.
:::

## Set up the client

If you don't have a table at hand, write a small one:

```python file=./snippets/external_table.py start=start:write-sample end=end:write-sample
```

Set up the client for your interface:

:::tab[Python SDK]
Start Python with the SDK:

```bash
uv run --with unitycatalog-client==0.8.0 --with deltalake==1.6.6 \
  --with polars==1.44.2 --with "daft[unity]==0.7.25" --with tenacity \
  --with duckdb==2.0.0 python -m asyncio
```

```python file=./snippets/external_table.py start=start:connect end=end:connect
```
:::

:::tab[CLI]
```bash file=./snippets/external_table.sh start=start:setup end=end:setup
```
:::

## Describe the table's columns

The catalog stores its own copy of the table's columns. You supply them when you
register the table, and they should match the Delta schema.

:::tab[Python SDK]
Each `ColumnInfo` needs a type name, a SQL type string, and `type_json`, the
column's JSON in Delta schema form. Reading the schema from the Delta log
provides all three:

```python file=./snippets/external_table.py start=start:columns end=end:columns
```
:::

:::tab[CLI]
The CLI takes the columns as one `"name TYPE, ..."` string and builds the column
metadata itself. Supported types: `BOOLEAN`, `BYTE`, `SHORT`, `INT`, `LONG`,
`FLOAT`, `DOUBLE`, `DATE`, `TIMESTAMP`, `TIMESTAMP_NTZ`, `STRING`, `BINARY`,
`DECIMAL(p,s)` (a bare `DECIMAL` is `DECIMAL(10,0)`), `GEOMETRY`, and
`GEOGRAPHY`. The spatial types take an optional coordinate reference system,
and `GEOGRAPHY` an edge algorithm, such as
`location GEOMETRY(OGC:CRS84), area GEOGRAPHY(OGC:CRS84, spherical)`; without
them they default to `OGC:CRS84` and `spherical`.
:::

## Register the table

Create the table with type `EXTERNAL`, format `DELTA`, and the table's
location.

::::tab[Python SDK]
```python file=./snippets/external_table.py start=start:register end=end:register
```
::::

::::tab[CLI]
```bash file=./snippets/external_table.sh start=start:register end=end:register
```

:::note
Unlike the API, the CLI creates an empty Delta table if the location doesn't
have one. If the location already holds a Delta table, the CLI leaves it
unchanged.
:::
::::

:::warning
Registration is metadata only. The server doesn't check that the location exists
or that the columns match the files. A typo in `storage_location` still
registers, and the error surfaces later, when an engine tries to read the
table.
:::

For Parquet, CSV, and other formats, see
[Table storage formats](../table-storage-formats/index.md).

**Required privileges:** `USE_CATALOG` on the catalog (or ownership of it),
plus ownership of the schema or `USE_SCHEMA` and `CREATE_TABLE` on it. The
location must not overlap another table or volume. If it falls inside an
external location, you also need `CREATE_EXTERNAL_TABLE` on that external
location, or ownership of it.

## View the table

:::tab[Python SDK]
```python file=./snippets/external_table.py start=start:view end=end:view
```
:::

:::tab[CLI]
```bash file=./snippets/external_table.sh start=start:view end=end:view
```
:::

**Required privileges:** `SELECT`, `MANAGE`, or ownership on the table, plus
`USE_SCHEMA` and `USE_CATALOG`. Owners or managers of the schema (with
`USE_CATALOG`) or the catalog, and the metastore owner, can also view it.

## Read the data

Unity Catalog isn't in the data path. A client looks up the table, then reads
the files at `storage_location` with a Delta reader.

:::tab[Python SDK]
```python file=./snippets/external_table.py start=start:read end=end:read
```
:::

:::tab[CLI]
```bash file=./snippets/external_table.sh start=start:read end=end:read
```

`table read` runs inside the server container, so it reads the files at the
container's view of `storage_location`.
:::

:::tab[Polars]
```python file=./snippets/read_engines.py start=start:polars end=end:polars
```

Polars looks up the table by name and reads its location. See
[Query Unity Catalog tables from Python DataFrame libraries](../python-dataframes/index.md).
:::

:::tab[Daft]
```python file=./snippets/read_engines.py start=start:daft end=end:daft
```

See
[Query Unity Catalog tables from Python DataFrame libraries](../python-dataframes/index.md).
:::

:::tab[DuckDB]
```python file=./snippets/read_engines.py start=start:duckdb end=end:duckdb
```

See [Read and write Unity Catalog tables from DuckDB](../duckdb/index.md).
:::

On cloud storage, the reader also needs credentials. A client with the right
privileges can ask the server for short-lived ones; see
[Credential vending](../../explanation/credential-vending/index.md).

## Change a registered table

To change an external table's columns or comment, drop it and register it
again. The data isn't affected. For Delta tables that Unity Catalog manages,
engines change the schema and properties through Delta commits instead.

## Drop the table

Dropping an external table deletes only the catalog entry.

:::tab[Python SDK]
```python file=./snippets/external_table.py start=start:drop end=end:drop
```
:::

:::tab[CLI]
```bash file=./snippets/external_table.sh start=start:drop end=end:drop
```
:::

The files at the old location are untouched. You can read them by path or
register them again. To delete the data too, delete the files with your storage
tools.

**Required privileges:** ownership of or `MANAGE` on the table plus
`USE_SCHEMA` and `USE_CATALOG`, or ownership of or `MANAGE` on the schema (with
`USE_CATALOG`) or the catalog.

## Next steps

- [Manage volumes](../manage-volumes/index.md) to govern
  non-tabular files in the same schema.
- [Credential vending](../../explanation/credential-vending/index.md) explains
  how engines get access to cloud storage.
