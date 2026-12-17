---
title: Configure S3-compatible storage
summary: Register MinIO AIStor, VAST, RustFS, or another S3-compatible store with an access key credential and an external location that names its endpoint, then vend path-scoped sessions.
diataxis: how-to
project: unitycatalog
references:
  - unityCatalogServer
  - lakehouse.objectStorage
  - lakehouse.credential
  - lakehouse.externalLocation
status: ready
---

A [Unity Catalog](model:unityCatalogServer) server reaches S3-compatible
storage, such as MinIO AIStor, VAST, Ceph, or RustFS, with an access key pair of the store
instead of an IAM role. With the store's Security Token Service (STS), the
server vends short-lived sessions scoped to a path. Two catalog objects are involved:

| Name on this page | What it is |
| --- | --- |
| Storage credential `lake_storage` | The store's access key pair, and optionally a role to assume on its STS. The server encrypts the secret key. |
| External location `lake` | Binds `s3://lake` to the credential and names the store's S3 endpoint. |

Paths stay `s3://<bucket>/<path>`. The server sends requests for a path to the
endpoint of the external location that covers it, and every credential it vends
carries that endpoint, so clients don't need their own endpoint setting.

:::prerequisites
- [uv](https://docs.astral.sh/uv/getting-started/installation/), for the
  Python examples, and the [AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html).
- A server with a credential encryption key:
  [Set and rotate the credential encryption key](../credential-encryption-key/index.md).
- A bucket named `lake` on the store.
:::

## Start a store

The steps below read the store from four variables: its S3 endpoint in
`S3_ENDPOINT`, its access key pair in `S3_ACCESS_KEY_ID` and
`S3_SECRET_ACCESS_KEY`, and the role to assume on its STS in `S3_ROLE_ARN`.
Export them for your own store, or start one of the docs' environments, each
with Unity Catalog and a PostgreSQL metastore beside the store:

::::tab[RustFS]
RustFS runs on this machine, and its root key pair can assume any role:

:::environment{key="uc-local/compose.yaml"}
:::

```bash
export S3_ENDPOINT=http://s3.uc-local.localhost:9000
export S3_ACCESS_KEY_ID=rustfs-root S3_SECRET_ACCESS_KEY=rustfs-root-secret
export S3_ROLE_ARN=arn:aws:iam:::role/lake
```

Create the bucket:

```bash file=./snippets/s3_compatible.sh start=start:bucket end=end:bucket
```
::::

::::tab[MinIO AIStor]
MinIO AIStor runs on this machine on an AIStor Free license, which covers a
single node. Its setup creates the `lake` bucket and a user allowed only that
bucket, because MinIO refuses `AssumeRole` with the root keys:

:::deployment{key="uc-aistor/compose.yaml"}
:::

```bash
export S3_ENDPOINT=http://s3.uc-aistor.localhost:9000
export S3_ACCESS_KEY_ID=aistor-stack S3_SECRET_ACCESS_KEY=aistor-stack-secret
export S3_ROLE_ARN=arn:aws:iam:::role/lake
```

MinIO ignores the role: a session gets the policy of the user who assumed
it, narrowed to the path the server vends for.

On an [AIStor server](https://www.min.io/download/aistor-server) of your own,
register a user other than root, with a policy that allows the bucket. Unity
Catalog calls the endpoint from the server and clients call it from their own
hosts, so use a host name both resolve, never `localhost`.
::::

::::tab[VAST]
A VAST cluster serves S3 at a virtual IP pool of the tenant that owns the
bucket. Unity Catalog and PostgreSQL run on this machine, and the setup creates
the `lake` bucket on the cluster with an S3 user's key pair. Export the
cluster's `VAST_S3_ENDPOINT`, `VAST_S3_ACCESS_KEY_ID`,
`VAST_S3_SECRET_ACCESS_KEY`, and `VAST_S3_ROLE_ARN` before the bucket step.
Only that step reads them, so the stack starts without rendering again:

:::deployment{key="uc-vast/compose.yaml"}
:::

```bash
export S3_ENDPOINT=$VAST_S3_ENDPOINT
export S3_ACCESS_KEY_ID=$VAST_S3_ACCESS_KEY_ID S3_SECRET_ACCESS_KEY=$VAST_S3_SECRET_ACCESS_KEY
export S3_ROLE_ARN=$VAST_S3_ROLE_ARN
```

VAST's STS answers only over HTTPS, so `S3_ENDPOINT` is an `https://` URL, and
the role's trust policy names the S3 user. For a cluster without a role, create
the credential as in [Vend without STS](#vend-without-sts).
::::

## Set up the client

Set up the client for your interface:

:::tab[Python SDK]
Start Python with the SDK:

```bash
uv run --with unitycatalog-client==0.8.0 --with obstore==0.11.1 python -m asyncio
```

```python file=./snippets/s3_compatible.py start=start:connect end=end:connect
```

Create the API objects from an open client:
`async with ApiClient(config) as api: credentials = CredentialsApi(api)`.
:::

:::tab[CLI]
```bash file=./snippets/s3_compatible.sh start=start:setup end=end:setup
```

The CLI connects to `http://localhost:8080` by default. Pass `--server` and
`--auth_token` to reach a different server.
:::

## Create a storage credential

Register the key pair as an `s3_compatible_access_key` credential with the
`STORAGE` purpose:

:::tab[Python SDK]
```python file=./snippets/s3_compatible.py start=start:create-credential end=end:create-credential
```
:::

:::tab[CLI]
```bash file=./snippets/s3_compatible.sh start=start:create-credential end=end:create-credential
```
:::

The response carries `access_key_id` and `role_arn`, never the secret key.

`role_arn` makes the server call `AssumeRole` on the store's STS with the key
pair and vend the resulting session, narrowed to the requested path and
operation. It must start with `arn:`. A store that ignores roles, such as
MinIO, still needs an ARN-shaped value. The server sends `AssumeRole` to the
external location's endpoint. If the store's STS answers elsewhere, set
`sts_endpoint` (`--s3_sts_endpoint`) to its `http[s]://host[:port]`, with no
path. The server calls it itself and never vends it. Without `role_arn`, see
[Vend without STS](#vend-without-sts).

**Required privileges:** ownership of the metastore, or `CREATE STORAGE
CREDENTIAL` on it.

## Create an external location

An external location makes the server use the credential for every path under
its URL. For an S3-compatible credential, it must be an `s3://` URL and must
name the store's `endpoint`, as `http[s]://host[:port]`:

:::tab[Python SDK]
```python file=./snippets/s3_compatible.py start=start:create-location end=end:create-location
```
:::

:::tab[CLI]
```bash file=./snippets/s3_compatible.sh start=start:create-location end=end:create-location
```
:::

`path_style_access: true` makes clients name the bucket in the request path
(`http://s3.uc-local.localhost:9000/lake/…`). Without it, they use
virtual-hosted requests, which put the bucket in the host name
(`http://lake.s3.uc-local.localhost:9000/…`). Virtual-hosted is the default
because it's the Amazon S3 addressing style that S3 clients send unless told
otherwise. It needs a store that answers on `<bucket>.<host>` and DNS that
resolves those names, and a bucket name that's a host name label: 3 to 63
lowercase letters, digits, and hyphens, without dots. Turn on path style for a
store reached by an IP address, or by a host name without a wildcard record.

Each external location has one endpoint, so one credential can serve buckets
on several stores, and one bucket name can live on two stores under different
locations. Locations can't overlap.

**Required privileges:** ownership of the metastore; or `CREATE EXTERNAL
LOCATION` on the metastore plus ownership of, or `CREATE EXTERNAL LOCATION` on,
the storage credential.

## Check that the server vends credentials

Ask for temporary credentials on a path under the location. With `role_arn`,
the response holds a session from the store's STS in `aws_temp_credentials`,
and the location's settings in `external_location_settings.s3_compatible`:
its `endpoint`, `region`, and `path_style_access`.

:::tab[Python SDK]
The example writes and lists a file with the vended session, at the vended
endpoint. obstore sends path-style requests to a custom endpoint:

```python file=./snippets/s3_compatible.py start=start:verify end=end:verify
```
:::

:::tab[CLI]
The `uc` CLI has no command for this, so call the REST API:

```bash file=./snippets/s3_compatible.sh start=start:verify end=end:verify
```

To use the session with the AWS CLI, export `access_key_id`,
`secret_access_key`, and `session_token` as `AWS_ACCESS_KEY_ID`,
`AWS_SECRET_ACCESS_KEY`, and `AWS_SESSION_TOKEN`, and the endpoint as
`AWS_ENDPOINT_URL_S3`.
:::

The session reaches only the requested path. Keys vended for
`s3://lake/landing` with `PATH_READ_WRITE` can't write to, list, or read
`s3://lake/curated` or `s3://lake/landing-other`, and keys vended with
`PATH_READ` can't write under `s3://lake/landing`. The region is the one the
store reports for the bucket, or `us-east-1` if it reports none.

A client that ignores `external_location_settings` sends the vended keys to
Amazon S3 instead of your store. Give such clients the endpoint themselves, or
don't vend keys to them.

**Required privileges:** for a path that no table, volume, or registered model
owns, ownership of the metastore or of the external location, or `READ FILES`
on the location (`PATH_READ`) or both `READ FILES` and `WRITE FILES`
(`PATH_READ_WRITE`). For a path inside a table or volume, the usual privileges
on that object apply instead.

## Vend without STS

For a store without STS, register the credential without `role_arn`. An update
replaces the whole key, so it repeats the secret key, and leaving out
`role_arn` removes it:

:::tab[Python SDK]
```python file=./snippets/s3_compatible.py start=start:static-keys end=end:static-keys
```
:::

:::tab[CLI]
```bash file=./snippets/s3_compatible.sh start=start:static-keys end=end:static-keys
```
:::

The key pair is then the server's own identity for the store, and the server
property `server.s3-compatible-storage.static-key-vending` decides what clients
receive:

- `endpoint-only`, the default: the location's settings, but no keys. Engines
  bring their own key pair.
- `static-key`: the key pair itself. It isn't narrowed to the requested path or
  operation, so any client that may read one table can use it for everything
  the key reaches, writes included. Changing privileges in Unity Catalog doesn't
  revoke a key pair the server already vended.

To vend the key pair, set the property in `server.properties` and restart the
server:

```properties file=./server.s3-compatible.properties title="server.properties"
```

Without `role_arn`, the vended `expiration_time` is an hour ahead in both
modes. It's when a client may fetch again to pick up a changed endpoint or key
pair, not when the keys expire.

## Update or delete an external location

Update an external location's endpoint, addressing style, credential, comment,
or name:

:::tab[Python SDK]
```python file=./snippets/s3_compatible.py start=start:update-location end=end:update-location
```
:::

:::tab[CLI]
```bash file=./snippets/s3_compatible.sh start=start:update-location end=end:update-location
```
:::

:::warning
A new `endpoint` moves data access for every path under the location to the
new host, including tables and volumes that other principals own. While a
table, volume, or registered model is stored under the location, or a catalog
or schema keeps its managed storage there, the server refuses to change
`endpoint` or `path_style_access` unless you pass `force`.
:::

A location keeps its kind of storage: one with an endpoint takes only another
`s3_compatible_access_key` credential. To move a location to other storage,
delete it and create a new one. Delete the location first, then the credential:

:::tab[Python SDK]
```python file=./snippets/s3_compatible.py start=start:delete end=end:delete
```
:::

:::tab[CLI]
```bash file=./snippets/s3_compatible.sh start=start:delete end=end:delete
```
:::

Deleting either object removes only the catalog entry. The bucket and its data
stay.

**Required privileges:** to update, ownership of the metastore, or ownership of
or `MANAGE` on the location plus ownership of (or `CREATE EXTERNAL LOCATION` on)
any new credential. To delete, ownership of or `MANAGE` on the object, or
ownership of the metastore.

## Next steps

- [Set managed storage for catalogs and schemas](../managed-storage-s3/index.md)
  under this external location.
- [Read and write files with obstore](../obstore-credentials/index.md) using
  the credentials the server vends.
- Learn [how credential vending works](../../explanation/credential-vending/index.md).
