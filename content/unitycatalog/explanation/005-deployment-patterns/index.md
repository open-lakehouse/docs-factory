---
title: "Deployment patterns: local, hybrid, and hosted"
summary: "Unity Catalog keeps its catalog in a database and object storage, so you deploy it locally, hybrid (local server, hosted stores), or fully hosted."
diataxis: explanation
project: unitycatalog
explains: lakehouse.metadataStore
references:
  - unityCatalogServer
  - postgresql
  - lakehouse.objectStorage
  - lakehouse.credentialIssuer
  - lakehouse.governance.authorization
  - openPolicyAgent
status: draft
---

A [Unity Catalog](model:unityCatalogServer) deployment has three parts: the
server, a database that holds the catalog's metadata (its
[metadata store](model:lakehouse.metadataStore)), and
[object storage](model:lakehouse.objectStorage) that holds the files of its
tables and volumes. By default the metadata store is an H2 file inside the
server, so the catalog is lost with the server's container. Every pattern here uses
[PostgreSQL](model:postgresql) instead (see
[Configure PostgreSQL as the metadata database](../../how-to/configure-backend-db/index.md)),
and then the server keeps no catalog state of its own: every catalog, schema,
table, and grant is a row in the database, and every file is in storage.
Deploying Unity Catalog therefore comes down to where those two stores live
and where the server runs. Each pattern below moves one more part off your
machine.

| Pattern | Server | Metadata and data | Who shares the catalog |
| --- | --- | --- | --- |
| [Local](#local-everything-on-one-machine) | your machine | your machine's disk | you |
| [Hybrid](#hybrid-a-local-server-with-hosted-state) | each person's machine | a hosted database and bucket | everyone with the database credentials |
| [Fully hosted](#fully-hosted-only-clients-on-your-machine) | the cloud | the cloud | every client the server authenticates |

The local and hybrid patterns are environments these docs generate with
Trestle, and their diagrams below are the environments' plans: select a node's
file count to read the configuration it runs with.

## Local: everything on one machine

The server, PostgreSQL, and RustFS, an S3-compatible object store, run as
containers on one machine under Docker Compose. There is no client-facing
gateway: each service publishes its own port, Unity Catalog's REST API on
`8080` and the S3 API on `9000`, and clients call them directly. RustFS
answers as `s3.uc-local.localhost`, a name that resolves to your own machine
on the host and to the RustFS container inside the stack, so the endpoint the
server vends works from both.

```trestle uc-local
Clients on the host reach Unity Catalog on port 8080 and RustFS on port 9000; Unity Catalog keeps its metadata in PostgreSQL and its files in RustFS
```

The two stores persist differently. PostgreSQL writes the catalog's metadata
into the environment's `.data/postgres` folder, a bind mount, so the catalog
survives `docker compose down`, a new server container, and even
`docker compose down -v`. RustFS keeps the files in the `rustfs-data` Docker
volume, which `down -v` deletes. On start, the stack registers the bucket with
the server as an S3-compatible storage credential and an external location
with the store's endpoint. The server then vends credentials for it from
RustFS's own STS, scoped to a path like on Amazon S3 (see
[Credential vending](../credential-vending/index.md)).

:::warning
`docker compose down -v` deletes the files of every table and volume, but the
catalog in `.data/postgres` keeps the entries that point at them. To start
over, follow
[Stop or reset the server](../../how-to/run-local-server/index.md#stop-or-reset-the-server).
:::

The server runs with authorization disabled: whoever can reach port `8080`
acts as the administrator. The ports aren't bound to the loopback address, so
other machines on your network can reach them too. That makes it a
single-user development setup. It depends on one machine, it doesn't isolate
anyone who connects, and the stack starts with one command.

Choose it for development and learning, and for tests that need a fresh
catalog each run. It stops fitting when a second person needs the same catalog
with their own access, or when the catalog has to outlive your machine.

## Hybrid: a local server with hosted state

The hybrid pattern moves the two stores to hosted services and keeps the
server on your machine. Compared with the local pattern, only the stores
change: [PostgreSQL](model:postgresql) becomes a Neon project, and RustFS
becomes a bucket on hosted object storage. Unity Catalog still runs in a
container on your machine.

```trestle uc-hybrid
Clients on the host reach Unity Catalog on port 8080; Unity Catalog keeps its metadata in a hosted PostgreSQL database on Neon and its files in a bucket on an external S3-compatible store
```

Because the catalog lives in the database, this is already a shared
deployment. Each person runs the same environment with the same database
credentials, and every server reads and writes the same catalog. A
catalog one server creates is listed by the others, and both servers still
list it after a restart. This page's script, `shared_database.py`, checks that
with two servers on the local pattern's database. These docs haven't yet run
the hybrid environment against a real Neon project and bucket.

The stores have to exist before the stack starts, so one person provisions
them: they create the Neon project and the bucket, and share the `secrets.env`
that provisioning saves. Everyone else puts that file beside the environment,
renders the stack again, and starts it. The
[environment's archive](/env/uc-hybrid.tar.gz) holds those steps in its
`README.md`.

Run the pattern on object storage the server can vend credentials for:
storage with an STS-style role-assumption API, where the server calls
`AssumeRole` on a storage role and hands clients a credential scoped to one
table or volume that expires after an hour (see
[Credential vending](../credential-vending/index.md)). Amazon S3 is one such
store; the local pattern's RustFS, registered as S3-compatible storage, is
another. Then the database credentials are the only
secret the participants share:

- **There is no access control between participants.** Each server runs with
  authorization disabled, and anyone with the database password can change
  the catalog directly. Share the credentials only with people you would make
  administrators.
- **The server vends storage credentials, so no one shares a bucket key.**
  The bucket is registered with the catalog as a storage credential and an
  external location, and engines ask the server for a credential before they
  read or write a table or volume. The server signs its `AssumeRole` calls
  through the default credential chain, as an identity the storage role
  trusts (see
  [Configure AWS storage credentials and external locations](../../how-to/configure-aws-storage/index.md#run-the-server-as-a-master-role)).
- **The `uc-hybrid` environment doesn't vend yet.** It selects a generic
  S3-compatible store and registers a bucket only when it has an IAM role for
  it, so its bucket stays unregistered. Its `secrets.env` carries a bucket
  key, and engines read and write the bucket with it. Clients that rely on
  vended credentials don't work, and neither does managed storage: credential
  requests for those objects fail with `FAILED_PRECONDITION`. Share a
  storage key only in a sandbox: a key that opens every file goes around the
  catalog.

Choose it for a small team that trusts each other: a shared sandbox, a
workshop, or a demo that has to survive a laptop restart. It lets you start
growing a lakehouse alongside the business with people you'd hand the keys to
anyway, because each participant holds the database login and can change the
metadata without asking the catalog, and each server vends to any caller.
When the catalog has to decide who may read or change what, move to the
[fully hosted](#fully-hosted-only-clients-on-your-machine) pattern, where the
server keeps those credentials.

## Fully hosted: only clients on your machine

The last step moves the server too. Unity Catalog runs in the cloud, next to
a managed PostgreSQL database and the object storage. Your machine runs only
clients: engines, SDKs, and the CLI, which reach the catalog over HTTPS.

```likec4 ucDeploymentPatterns_hosted
Clients on your machine call Unity Catalog in the cloud over its REST API and
read and write Amazon S3 with vended credentials; in the cloud, Unity Catalog
keeps its metadata in PostgreSQL and its files in Amazon S3
```

What changes is where the secrets live. The database password and the
storage identity stay in the cloud with the server, and clients hold only
their own token and the short-lived credentials the server vends. The example
here uses Amazon S3, where the server vends by assuming an IAM role. The server
also vends for Azure Data Lake Storage and Google Cloud Storage; see
[How the server mints a credential](../credential-vending/index.md#how-the-server-mints-a-credential).
Compared with the hybrid pattern, the database password and the server's
cloud identity leave the participants' machines.

With clients on the other side of a network, the catalog sits at the trust
boundary that [Credential vending](../credential-vending/index.md)
describes, so the server has to turn on authentication and authorization
before anyone else reaches it: see
[Ownership and privileges](../uc-basics/index.md#ownership-and-privileges),
the bootstrap administrator in
[Principals and users](../uc-basics/index.md#principals-and-users), and the
server's `server.allowed-issuers` and `server.audiences` settings.

The server still keeps no catalog state of its own, but every replica has to
sign and check tokens with the same key. Set
`server.token-signing-private-key-file` to one RSA private key on every
replica, for example a read-only mount of a Kubernetes Secret
([Configuration](https://github.com/unitycatalog/unitycatalog/blob/v0.8.0/docs/server/configuration.md#configuration)).
Without it, each server generates `private_key.der` and `public_key.der` in
`etc/conf` on first start
([`SecurityConfiguration.java`](https://github.com/unitycatalog/unitycatalog/blob/v0.8.0/server/src/main/java/io/unitycatalog/server/security/SecurityConfiguration.java)),
so replicas that start together on an empty folder can create mismatched
keys. Create the key before any replica starts, persist it, and give every
replica the same copy. Each replica also holds its authorization policy in
memory and doesn't reload grants made on another replica unless
`server.authorization.policy-refresh=true` is set
([Multiple server instances](https://github.com/unitycatalog/unitycatalog/blob/v0.8.0/docs/server/auth.md#multiple-server-instances)).

No environment in these docs renders this pattern. The diagram comes from the
architecture model instead. The database half is the same as in the hybrid
pattern: [Configure PostgreSQL as the metadata database](../../how-to/configure-backend-db/index.md)
points a server at PostgreSQL, and
[Configure AWS storage credentials and external locations](../../how-to/configure-aws-storage/index.md)
sets up vending on S3.

Choose it when the catalog serves people or jobs you don't sit next to, such
as production pipelines, and when the storage keys should stay in the cloud.

## Who decides access, and the record of it

Once authorization is on, a hosted deployment chooses where access decisions
come from and whether the server keeps a record of them. Neither choice
changes the database or the storage layout.

<!-- Verification: these Trestle environments have no OPA module and run
without authorization, so this section has no script. It's cited from
docs/server/auth.md (OPA authorization) and docs/server/configuration.md
(Audit records) at v0.8.0. -->
<!-- TODO: link blogs/uc-authorization for the deeper discussion once it's
published. -->

### Native grants or an external policy engine

By default the server decides from its own grants, the rows that the
permissions API writes to the metadata database. With
`server.authorization.provider=opa`, it asks Open Policy Agent instead
([OPA authorization](https://github.com/unitycatalog/unitycatalog/blob/v0.8.0/docs/server/auth.md#opa-authorization)):

| Setting | Value |
| --- | --- |
| `server.authorization.provider` | `opa` (the default is `casbin`, the native grants) |
| `server.authorization.opa.decision-url` | The OPA data API URL of your policy package, such as `http://localhost:8181/v1/data/uc/authz` |
| `server.authorization.opa.response-timeout` | An ISO-8601 duration for each call, such as `PT5S` |

The server keeps its own rules for which privileges an operation needs, and
asks OPA about each one as it evaluates them, `OWNER` included. Creating a
table, for example, can mean separate questions about `USE_CATALOG` on the
catalog, `USE_SCHEMA` and `CREATE_TABLE` on the schema, and
`CREATE_EXTERNAL_TABLE` on an external location. Each question carries the
user (`principal`: UUID, email, and external ID when the user has one), the
`privilege`, and the `resource`: its UUID, type, local name, and its parents
from schema up to catalog. It carries no grants, owners, groups, or cloud
credentials, so the policy looks up who may do what in its own data. OPA
answers with a boolean `result.allow`.

The decision point fails closed. A transport error, a timeout, an HTTP error,
or a missing or malformed decision fails the request with HTTP 503, and the
server never falls back to its own grants. Decisions aren't cached across
requests, so a large list can mean a call for every item.

The grant APIs keep working with OPA selected and keep writing native grants,
but OPA's answers ignore them. Creating and deleting objects still maintains
the native owner records, so switching back to native grants picks up every
change made in the meantime. One protection moves into the policy: the server
refuses to delete or deactivate a user only when OPA says that user holds
`OWNER` on the metastore.

### Audit records

`server.audit.sink` turns on audit records, which are off by default. The
server then writes one JSON record per storage credential it issues, per
permission change, and per storage cleanup it queues for a dropped managed
table, volume, model, or model version
([Audit records](https://github.com/unitycatalog/unitycatalog/blob/v0.8.0/docs/server/configuration.md#audit-records)):

- `io.unitycatalog.server.audit.FileAuditSink` writes each record to the Log4j
  `audit` logger, which the shipped configuration sends to
  `etc/logs/audit.log`. Point that logger at another appender to ship records
  elsewhere. The server refuses to start if the logger configuration could drop
  records silently.
- Your own class that implements `io.unitycatalog.server.audit.AuditSink`,
  for example one that queues records for a message service. It needs a public
  no-argument constructor on the server's classpath and must be thread-safe.

A credential record names the user, the request ID that also appears in
`server.log`, the storage location, the access asked for, and the expiry,
never the credential itself. Permission changes are recorded only with
authorization on, and an ownership transfer appears as `OWNER` revokes plus
the new `OWNER` grant. Records are best effort: one can be lost when the sink
fails or the server shuts down mid-request. `audit.log` rolls over like
`server.log`, so ship it to a log or security service to keep it.

## Next steps

- [Run a local Unity Catalog server](../../how-to/run-local-server/index.md)
- [Configure PostgreSQL as the metadata database](../../how-to/configure-backend-db/index.md)
- [Configure AWS storage credentials and external locations](../../how-to/configure-aws-storage/index.md)
