---
title: Provision users and manage ownership
summary: Register a Unity Catalog user, then hand them ownership of a catalog, schema, table, or any other securable with an owner update.
diataxis: how-to
project: unitycatalog
references:
  - unityCatalogServer
  - lakehouse.governance.authorization
status: draft
---

Every object in [Unity Catalog](model:unityCatalogServer) has one owner, a
user who holds all its privileges. Its creator owns it at first. To hand an
object to someone else, register them as a user, then set `owner` in the
object's update request. For how ownership fits the privilege model, see
[Ownership and privileges](../../explanation/uc-basics/index.md#ownership-and-privileges).

:::prerequisites
- [uv](https://docs.astral.sh/uv/getting-started/installation/), for the Python
  examples.
:::

<!-- Verification: ownership.py runs on the shared server, which has
authorization disabled. It pins each transfer, the unknown-user error, the
owner-only table update, and the SCIM behavior below. The authorization rules
(who may transfer to whom, the metastore-owner protection, and the UNAVAILABLE
reload failure) are cited from docs/server/auth.md and AuthorizedService.java
at v0.8.0 and are not exercised: no environment here enables authorization. -->

## Set up the client

Start Python with the SDK and `httpx`, which the users API needs because the SDK
doesn't wrap it:

```bash
uv run --with unitycatalog-client==0.8.0 --with httpx python -m asyncio
```

```python file=./snippets/ownership.py start=start:connect end=end:connect
```

Create each API class from an open client:
`async with ApiClient(config) as api: catalogs = CatalogsApi(api)`.

## Register a user

The server keeps its own user list, served by a System for Cross-domain Identity
Management (SCIM) 2.0 API under
`/api/1.0/unity-control/scim2/Users`. A new owner has to be on it. Register
them by email address:

```python file=./snippets/ownership.py start=start:register-user end=end:register-user
```

Send `displayName` and mark one email `primary`. Without either, the server
answers HTTP 500. Registering an email twice returns `409 Conflict`.

Deleting a user (`DELETE …/scim2/Users/{id}`) keeps the record and sets
`active` to `false`, so the email stays registered. With authorization
enabled, the server refuses to delete or deactivate the metastore owner.

**Required privileges:** ownership of the metastore, for every users API call
except `/scim2/Me`.

## Transfer ownership of a catalog

Set `owner` to the new owner's email address. The response, and every later
read, names the new owner:

```python file=./snippets/ownership.py start=start:transfer-catalog end=end:transfer-catalog
```

Ownership doesn't cascade. The schemas and tables in the catalog keep their
owners, though the catalog's owner can manage them through the catalog.

## Transfer schemas, tables, and other objects

Every securable with an owner takes the same field in its update request:
schemas, tables and views, volumes, functions, and registered models:

```python file=./snippets/ownership.py start=start:transfer-children end=end:transfer-children
```

A table or function update changes only the owner. `owner` is its one
required field, and the server ignores anything else in the request. Change a
table's columns and properties through an engine instead (see
[Manage table schemas and properties](../change-table-schema/index.md)). For
catalogs, schemas, volumes, and registered models, `owner` can travel with
other changes in one request.

Storage credentials and external locations transfer the same way:

```python file=./snippets/ownership.py start=start:transfer-storage end=end:transfer-storage
```

:::warning
Credential and external location updates used to ignore `owner`; they now
apply it. A client that copies an object's old owner into every update request
can undo a transfer someone else made. Leave `owner` out of requests that
change other fields.
:::

## Handle a failed transfer

The new owner must be a registered user. An unknown email fails with
`NOT_FOUND`, and the object keeps its owner:

```python file=./snippets/ownership.py start=start:unknown-user end=end:unknown-user
```

An empty `owner` fails with `INVALID_ARGUMENT` (`New owner must be specified.`).

The server saves the new owner and its `OWNER` grant in one transaction, then
reloads its in-memory permissions. If that reload fails, the request returns
`UNAVAILABLE` even though the transfer may have committed. Until a reload
succeeds, that server denies every permission check, a metastore admin's
included, and each denied request retries the reload. Read the object's
`owner` once requests succeed again before you retry the transfer
([`auth.md`, Ownership transfer](https://github.com/unitycatalog/unitycatalog/blob/v0.8.0/docs/server/auth.md#ownership-transfer)).

With several server instances on one database, the others see the transfer
only once they reload their permissions. Set
`server.authorization.policy-refresh=true` on every instance
([Multiple server instances](https://github.com/unitycatalog/unitycatalog/blob/v0.8.0/docs/server/auth.md#multiple-server-instances)).

## Required privileges

With authorization enabled:

- **Transfer an object:** ownership of the object or `MANAGE` on it, or
  ownership of or `MANAGE` on its catalog or schema, with `USE CATALOG` and
  `USE SCHEMA` above the level where you hold it. The metastore owner can
  transfer any object in a request that changes nothing but `owner`.
- **Transfer a view, function, or registered model to someone else:** only the
  metastore owner. Other principals who may transfer it can transfer it only to
  themselves (`AuthorizedService.java`,
  [`validateOwnerTransfer`](https://github.com/unitycatalog/unitycatalog/blob/v0.8.0/server/src/main/java/io/unitycatalog/server/service/AuthorizedService.java)).

The audit log, when it's turned on, records each transfer as an `OWNER`
revoke and a new `OWNER` grant
([Audit records](https://github.com/unitycatalog/unitycatalog/blob/v0.8.0/docs/server/configuration.md#audit-records)).

## Next steps

- [Learn how ownership and privileges work](../../explanation/uc-basics/index.md#ownership-and-privileges)
- [Manage catalogs and schemas](../manage-catalogs-and-schemas/index.md)
- [Manage volumes](../manage-volumes/index.md)
