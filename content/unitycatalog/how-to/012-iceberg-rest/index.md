---
title: Use Iceberg REST clients with Unity Catalog
summary: Connect Spark, DuckDB, PyIceberg, and DataFusion to Unity Catalog's Iceberg REST API, then create, write, change, rename, and drop managed Iceberg tables with vended S3 credentials.
diataxis: how-to
project: unitycatalog
references:
  - unityCatalogServer
  - icebergRestSpec
  - icebergSpec
  - apacheSpark
  - duckdb
  - icebergRust
  - datafusion
status: ready
---

[Unity Catalog](model:unityCatalogServer) serves the
[Iceberg REST catalog API](model:icebergRestSpec), so any client that speaks
it can create, write, read, rename, and drop [Iceberg](model:icebergSpec)
tables in a Unity Catalog catalog. The server allocates storage for each new
table and vends short-lived credentials for it, so clients never hold bucket
keys. Iceberg tables live next to Delta tables in the same schemas, under the
same privileges.

:::prerequisites
- A catalog with managed storage on S3, such as `retail`:
  [Set managed storage for catalogs and schemas on S3](../managed-storage-s3/index.md).
- [uv](https://docs.astral.sh/uv/getting-started/installation/).
- [Java 17](https://adoptium.net/temurin/releases/?version=17), for Spark.
- [Rust](https://www.rust-lang.org/tools/install), for DataFusion.
:::

## How Iceberg names map to the catalog

Every client is configured with the same three values:

| Iceberg REST setting | Value |
| --- | --- |
| Catalog URI | `http://localhost:8080/api/2.1/unity-catalog/iceberg` |
| Warehouse | The name of one Unity Catalog catalog, here `retail`. A client works with one catalog at a time; configure a second client catalog for another. |
| Token | A Unity Catalog access token, sent as a bearer token. The local server has authorization disabled and accepts any value. |

Inside that catalog, an Iceberg namespace is a Unity Catalog schema, and an
Iceberg table is a table whose data source format is `ICEBERG`. Namespaces
don't nest. A table created without a location is a managed table under the
schema's or catalog's storage root; the server records where it lives and
deletes its files when you drop it.

Through this API, the server lists Iceberg tables, and Delta tables only when
they carry UniForm Iceberg metadata. Reach other Delta tables with a Delta
client, or [with both in one Spark session](#join-delta-and-iceberg-tables-in-spark).

## Connect a client

:::tab[Spark]
Open a Python session with PySpark:

```bash
uv run --with pyspark==4.1.0 python
```

```python file=./snippets/spark_iceberg.py start=start:session end=end:session
```

This is Iceberg's own Spark catalog, not the Unity Catalog connector. The
Iceberg runtime is built per Spark minor version, and the AWS bundle adds the
S3 file system that reads and writes table files with the credentials the
server vends. The `warehouse` setting picks the Unity Catalog catalog. The
`retail` in `spark.sql.catalog.retail` is only Spark's name for it, and making
it the default catalog lets later statements name tables as `sales.orders`.
:::

::::tab[DuckDB]
Open a Python session with DuckDB:

```bash
uv run --with duckdb==2.0.0 python
```

Install and load the `iceberg` extension:

```python file=./snippets/duckdb_iceberg.py start=start:install end=end:install
```

Then create a secret that holds the token and attach the catalog:

```python file=./snippets/duckdb_iceberg.py start=start:attach end=end:attach
```

`ATTACH` takes the warehouse, here `retail`. DuckDB uses the credentials the
server vends for each table.

Turning off `iceberg_use_metadata_log` avoids an intermittent commit failure
on a session's second write to a table.

:::note
DuckDB doesn't read `AWS_ENDPOINT_URL`. Against the local environment's
simulated S3, point it at the endpoint yourself:

```python file=./snippets/duckdb_iceberg.py start=start:local-s3 end=end:local-s3
```

On real AWS, leave these settings out.
:::
::::

::::tab[PyIceberg]
Open a Python session with PyIceberg:

```bash
uv run --with "pyiceberg[pyarrow]==0.12.0" python
```

```python file=./snippets/pyiceberg_tables.py start=start:imports end=end:imports
```

```python file=./snippets/pyiceberg_tables.py start=start:connect end=end:connect
```

`load_catalog` takes the client-side name first, then the same three values.
PyIceberg uses the credentials the server vends for each table.

:::note
PyIceberg doesn't read `AWS_ENDPOINT_URL`. Against the local environment's
simulated S3, also export
`PYICEBERG_CATALOG__RETAIL__S3__ENDPOINT=http://localhost:9000` before you
start Python. The `RETAIL` part is the name you pass to `load_catalog`. On
real AWS, leave it unset.
:::
::::

:::tab[DataFusion]
Create a Cargo project with [iceberg-rust](model:icebergRust)'s REST catalog,
its [DataFusion](model:datafusion) integration and S3 storage, DataFusion, and
the Tokio runtime:

```bash
cargo new iceberg-datafusion && cd iceberg-datafusion
cargo add iceberg-datafusion --git https://github.com/apache/datafusion-iceberg --rev 8979482936eff6509e40c2e4e3bfc1235d965d60
cargo add iceberg iceberg-catalog-rest iceberg-storage-opendal --git https://github.com/apache/iceberg-rust --rev 5b82ab99aeaf50bf4f5b3b776ac9cd6380a5f3e3
cargo add datafusion@55.1
cargo add tokio --features macros,rt-multi-thread
```

The DataFusion integration isn't on crates.io, so the first command adds it
from a commit of its repository, and the next two add the iceberg-rust commit
and DataFusion release it builds on.

The steps below go into `src/main.rs`, in a
`#[tokio::main] async fn main() -> Result<(), Box<dyn std::error::Error>>`.
Run them with `cargo run`. They use these imports:

```rust file=./snippets/datafusion_iceberg.rs start=start:imports end=end:imports
```

```rust file=./snippets/datafusion_iceberg.rs start=start:connect end=end:connect
```

The REST catalog takes the same three values, and its S3 storage uses the
credentials the server vends for each table. `register_catalog` makes the
catalog's schemas DataFusion schemas, so SQL names a table
`retail.sales.orders`. Keep `catalog` as well: schemas and renames go through
it.
:::

## Create a schema

:::tab[Spark]
```python file=./snippets/spark_iceberg.py start=start:schema end=end:schema
```
:::

:::tab[DuckDB]
```python file=./snippets/duckdb_iceberg.py start=start:schema end=end:schema
```
:::

:::tab[PyIceberg]
```python file=./snippets/pyiceberg_tables.py start=start:schema end=end:schema
```
:::

:::tab[DataFusion]
```rust file=./snippets/datafusion_iceberg.rs start=start:schema end=end:schema
```

DataFusion SQL has no `CREATE SCHEMA` for an Iceberg catalog, so create the
namespace through the catalog. DataFusion lists the schemas when you create
the provider; create it again to query tables in the new schema.
:::

The new namespace is an ordinary Unity Catalog schema, `retail.staging`, and
other clients see it at once.

## Create a table

:::tab[Spark]
```python file=./snippets/spark_iceberg.py start=start:create end=end:create
```
:::

:::tab[DuckDB]
```python file=./snippets/duckdb_iceberg.py start=start:create end=end:create
```
:::

:::tab[PyIceberg]
```python file=./snippets/pyiceberg_tables.py start=start:create end=end:create
```
:::

:::tab[DataFusion]
```rust file=./snippets/datafusion_iceberg.rs start=start:create end=end:create
```
:::

The server creates the table as `MANAGED`, with data source format `ICEBERG`,
at a location under the catalog's storage root:
`s3://amzn-s3-demo-bucket/retail/managed/__unitystorage/catalogs/<catalog id>/tables/<table id>`.

## Write and read rows

:::tab[Spark]
```python file=./snippets/spark_iceberg.py start=start:write end=end:write
```

```python file=./snippets/spark_iceberg.py start=start:read end=end:read
```

```text
+--------+--------+------+
|order_id|customer|amount|
+--------+--------+------+
|       1|     ada|   9.5|
|       2|   grace|  20.0|
+--------+--------+------+
```
:::

:::tab[DuckDB]
```python file=./snippets/duckdb_iceberg.py start=start:write end=end:write
```

```python file=./snippets/duckdb_iceberg.py start=start:read end=end:read
```

```text
┌──────────┬──────────┬────────┐
│ order_id │ customer │ amount │
│  int64   │ varchar  │ double │
├──────────┼──────────┼────────┤
│        1 │ ada      │    9.5 │
│        2 │ grace    │   20.0 │
└──────────┴──────────┴────────┘
```
:::

:::tab[PyIceberg]
```python file=./snippets/pyiceberg_tables.py start=start:write end=end:write
```

```python file=./snippets/pyiceberg_tables.py start=start:read end=end:read
```

```text
pyarrow.Table
order_id: int64
customer: string
amount: double
----
order_id: [[1,2]]
customer: [["ada","grace"]]
amount: [[9.5,20]]
```
:::

:::tab[DataFusion]
```rust file=./snippets/datafusion_iceberg.rs start=start:write end=end:write
```

```rust file=./snippets/datafusion_iceberg.rs start=start:read end=end:read
```

```text
+----------+----------+--------+
| order_id | customer | amount |
+----------+----------+--------+
| 1        | ada      | 9.5    |
| 2        | grace    | 20.0   |
+----------+----------+--------+
```
:::

The client writes data and metadata files with the vended credentials, then
asks the server to commit the new snapshot. The server accepts a commit only if
the table hasn't changed since the client read it, so concurrent writers can't
overwrite each other.

## Update and delete rows

:::tab[Spark]
```python file=./snippets/spark_iceberg.py start=start:change end=end:change
```

`UPDATE`, `DELETE FROM`, and `MERGE INTO` need the Iceberg SQL extensions from
the session configuration.
:::

:::tab[DuckDB]
```python file=./snippets/duckdb_iceberg.py start=start:change end=end:change
```
:::

:::tab[PyIceberg]
```python file=./snippets/pyiceberg_tables.py start=start:change end=end:change
```

PyIceberg has no `UPDATE`. Replace the matching rows with `overwrite` and an
`overwrite_filter`.
:::

:::tab[DataFusion]
DataFusion's Iceberg integration has no `UPDATE` or `DELETE FROM`; its
`INSERT INTO` only appends.
:::

## Rename and drop a table

:::tab[Spark]
```python file=./snippets/spark_iceberg.py start=start:rename end=end:rename
```

```python file=./snippets/spark_iceberg.py start=start:drop end=end:drop
```
:::

:::tab[DuckDB]
```python file=./snippets/duckdb_iceberg.py start=start:rename end=end:rename
```

```python file=./snippets/duckdb_iceberg.py start=start:drop end=end:drop
```
:::

:::tab[PyIceberg]
```python file=./snippets/pyiceberg_tables.py start=start:rename end=end:rename
```

```python file=./snippets/pyiceberg_tables.py start=start:drop end=end:drop
```
:::

:::tab[DataFusion]
```rust file=./snippets/datafusion_iceberg.rs start=start:rename end=end:rename
```

```rust file=./snippets/datafusion_iceberg.rs start=start:drop end=end:drop
```

DataFusion SQL has no `ALTER TABLE … RENAME`, so rename through the catalog.
DataFusion keeps the table names it has already seen, so drop the renamed
table through the catalog too, or create the provider again before you name
it in SQL.
:::

A rename keeps the table in its schema. Dropping a managed table removes it
from the catalog, and a background worker on the server deletes its files. An
external table, one created with an explicit location, keeps its files; the
server accepts a purge request for it but leaves the files in place.

Only tables created through Iceberg REST can be dropped through it. Drop a
Delta table through Spark's Unity Catalog connector or the
[Unity Catalog API](../../tutorials/python-client/index.md).

## Unregister a managed table

Unregistering removes a managed Iceberg table from the catalog and keeps all
of its data and metadata files, where a drop schedules them for deletion. The
clients here have no call for it, so send the request directly. The response
carries the table's final `metadata-location` and `metadata`:

```python file=./snippets/unregister.py start=start:unregister end=end:unregister
```

Afterwards the catalog no longer has the table: loading it or committing to it
fails, and a second unregister returns 404 without the metadata, so keep
`metadata-location` from the first response. The server schedules no cleanup
for the files, even when you later force-delete the schema or catalog. A
storage lifecycle rule can still delete them.

To reach the files again through the catalog, request path credentials under
an external location that covers the table's folder: `READ FILES` to read, and
`WRITE FILES` too to write (see
[Request temporary credentials](../temporary-credentials/index.md)).

Unregister works only on native Iceberg tables of type `MANAGED`. An external
table, a Delta table, or a UniForm table returns HTTP 400. If the table changes
while the server reads its final metadata, the request returns 503 and the
table stays registered; send it again
([Unregistering a managed Iceberg table](https://github.com/unitycatalog/unitycatalog/blob/v0.8.0/docs/usage/api/iceberg.md#unregistering-a-managed-iceberg-table)).

## Endpoints the server implements

Paths are relative to `/api/2.1/unity-catalog/iceberg`, and the operation names
are the ones in the Iceberg REST catalog specification
([UC Iceberg REST API](https://github.com/unitycatalog/unitycatalog/blob/v0.8.0/docs/usage/api/iceberg.md#endpoints)):

| Method | Path | Operation |
| --- | --- | --- |
| `GET` | `/v1/config` | `getConfig` |
| `GET`, `POST` | `/v1/catalogs/{catalog}/namespaces` | `listNamespaces`, `createNamespace` |
| `HEAD`, `GET`, `DELETE` | `/v1/catalogs/{catalog}/namespaces/{namespace}` | `namespaceExists`, `loadNamespaceMetadata`, `dropNamespace` |
| `POST` | `/v1/catalogs/{catalog}/namespaces/{namespace}/properties` | `updateProperties` |
| `GET`, `POST` | `/v1/catalogs/{catalog}/namespaces/{namespace}/tables` | `listTables`, `createTable` |
| `HEAD`, `GET`, `POST`, `DELETE` | `/v1/catalogs/{catalog}/namespaces/{namespace}/tables/{table}` | `tableExists`, `loadTable`, `updateTable`, `dropTable` |
| `POST` | `/v1/catalogs/{catalog}/namespaces/{namespace}/tables/{table}/unregister` | `unregisterTable` |
| `GET` | `/v1/catalogs/{catalog}/namespaces/{namespace}/tables/{table}/credentials` | `loadCredentials` |
| `POST` | `/v1/catalogs/{catalog}/namespaces/{namespace}/tables/{table}/metrics` | `reportMetrics` |
| `POST` | `/v1/catalogs/{catalog}/tables/rename` | `renameTable` |
| `GET` | `/v1/catalogs/{catalog}/namespaces/{namespace}/views/{view}` | `loadView` |

`loadView` always returns 404: it exists because clients look for a view when
a table isn't found. The server accepts metrics reports but doesn't store
them. `getConfig` lists the endpoints the server supports.

Setting `server.iceberg-table.enabled=false` in `server.properties` turns off
the writes: creating, updating, renaming, and dropping namespaces and tables,
and unregistering tables. They return HTTP 400 with
`Iceberg table writes are currently disabled.`, and `getConfig` stops listing
them. Tables already created stay readable.

## Join Delta and Iceberg tables in Spark

One Spark session can hold both kinds of table: register the catalog twice,
once through the Unity Catalog connector for Delta tables and once through
Iceberg REST for Iceberg tables.

```python file=./snippets/spark_cross_format.py start=start:session end=end:session
```

The connector needs `hadoop-aws` for `s3://` paths; use the version that
matches your Spark's Hadoop libraries (3.4.2 for Spark 4.1). For the connector
settings, see [Use Spark with Unity Catalog](../configure-spark/index.md).
Create a table of each kind, then query them together:

```python file=./snippets/spark_cross_format.py start=start:tables end=end:tables
```

```python file=./snippets/spark_cross_format.py start=start:join end=end:join
```

```text
+-----+-----+
| name|total|
+-----+-----+
|  ada| 11.0|
|grace| 20.0|
+-----+-----+
```

Name each table through the catalog for its format. The connector lists the
Iceberg table too, but can't read it, and Iceberg REST doesn't list Delta
tables.

## Required privileges

With authorization enabled, the server checks the same privileges as for any
other table. Reading needs `USE CATALOG` on the catalog, `USE SCHEMA` on the
schema, and `SELECT` on the table. Writing also needs `MODIFY`; without it, the
server vends read-only credentials. Creating a table needs `CREATE TABLE` on the
schema, and creating a schema needs `CREATE SCHEMA` on the catalog. Dropping or
unregistering a table needs ownership of or `MANAGE` on the table, its schema,
or its catalog, with `USE CATALOG` and `USE SCHEMA` above that level. Owners have
all of these. See
[Core concepts](../../explanation/uc-basics/index.md#ownership-and-privileges).

## Next steps

- [Credential vending](../../explanation/credential-vending/index.md) explains
  how the server scopes the credentials it hands each client.
- [External tables and catalog-managed Delta tables](../../explanation/external-and-managed-tables/index.md)
  covers the Delta side of the same catalog.
- The [Iceberg REST catalog specification](https://github.com/apache/iceberg/blob/apache-iceberg-1.11.0/open-api/rest-catalog-open-api.yaml)
  lists the endpoints these clients call.
