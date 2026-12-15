---
title: Unity Catalog storage — credentials, external locations, and managed storage
slug: unity-catalog-storage
status: draft
tags: [unity-catalog, governance, lakehouse]
author: Robert Pack
target: unitycatalog
---

# Unity Catalog storage: credentials, external locations, and managed storage

**Unity Catalog manages and governs storage in the cloud or on-prem, and turns it from
a liability into a default-safe path.** Instead of scattering long-lived keys and
hand-maintaining bucket ACLs, you describe your storage with three small primitives —
credentials, external locations, and managed storage — and let the catalog vend
short-lived, downscoped access on demand. Unity Catalog 0.8 extends that to any
S3-compatible store, such as MinIO or RustFS, so the same model now covers a rack in
your data center or a container on your laptop. This post walks those primitives and
ends with a local stack you can try yourself.

## Key takeaways

- Almost everything in a lakehouse is **just files** — data, tables, notebooks, ML
  models, even agent extensions — so governing storage access is *the* foundational
  problem.
- Unity Catalog models storage with three primitives: a **credential** (a secret for a
  bucket), an **external location** (a URL plus a credential), and **managed storage**
  (the catalog owns the physical layout so you don't have to).
- **Grants** assign privileges to principals; **credential vending** then hands a
  client a short-lived, downscoped token instead of a long-lived key.
- Unity Catalog 0.8 adds first-class **S3-compatible storage**: register a MinIO,
  RustFS, or other S3-compatible bucket by its endpoint, and the catalog vends scoped
  credentials for it just like it does for Amazon S3.
- Powerful long-lived credentials live in exactly one place, users only
  ever hold short-lived downscoped ones, and a policy change takes effect almost
  immediately — no key rotation, no ACL sprawl.

## Always use the handrail

Safety only works when the safe path is the default path. When I worked near one of my
previous employer's manufacturing sites, you could spot colleagues even off the clock:
on any staircase, we'd walk in a neat line, holding the handrail as if our life
depended on it. Even a single step had a prominent sign telling you to hold on. I found
it funny at first — until you watch trains, cars, autonomous vehicles, and drones all
moving through confined space at one of the biggest manufacturing sites in the world,
and you realize safety has to be an automatic reaction, not a case-by-case judgment
call.

Your lakehouse is no different. A plethora of file-based assets has to be stored,
discovered, accessed, and governed, and I learned the hard way to assume everything I
build will end up in production — so I default to the safe practice every time. Use
version control for code. Handle authentication and authorization properly for every
remote service. Reach for the handrail. This post is about how Unity Catalog makes the
safe path the easy one for storage: streamlining collaboration across data teams,
keeping the security office happy, and removing a pile of day-to-day friction.

## It's all just files

Storage sits at the heart of every lakehouse, because nearly everything you touch along
the data value chain is a file on disk — data files, open tables, notebooks, ML models,
and, lately, the skills and extensions that agents run on. That makes storage the most
foundational building block in the architecture, and a reliable source of pain for the
people who operate it:

- Credentials get committed to repositories.
- Naming conventions and folder structures don't age well.
- User groups, access-control lists, and policies sprawl uncontrollably.

…and the list goes on. Unity Catalog (UC) mitigates all of these with a small set of
abstractions — the storage equivalent of always taking the handrail. Two of them are
the base you build everything else from:

- A **credential** is exactly what it sounds like: some secret that establishes trust
  with another service — here, a storage bucket (a "container", in some clouds).
  Passwords, tokens, and certificates are all flavours of credential.
- An **external location** is essentially a URL that references a storage path (say,
  `s3://my-bucket/path`) together with a credential to access it.

In many ways, that's already it. UC composes those two primitives into the
higher-level things you actually work with, each of which is *just a path within an
external location*:

- **Tables** — a path where the table's files live, ideally in an open table format
  like Delta or Iceberg.
- **Volumes** — a path holding arbitrary files.
- **Models** — you guessed it: files, ideally in an open, interchangeable format like
  ONNX.

## External vs. managed storage: who owns the layout?

The difference between an external location and managed storage is *who decides where
the bytes go*. With an external location, **you** own the storage and point UC at a
path you've already laid out. With **managed storage**, UC owns the physical layout: it
chooses the paths and lifecycle for the tables and volumes you create, so you never
have to invent a bucket structure or a naming scheme for physical files.

That matters more than it sounds, because [naming things is
hard](https://martinfowler.com/bliki/TwoHardThings.html) — and once you've named
something, you tend to regret it soon after. Managed storage makes the physical layout a
two-way door: you name your catalog, schema, and table at the logical level, and UC
handles the sustainable physical storage schema underneath. Fewer irreversible
decisions, less bikeshedding, a layout that stays coherent as the estate grows.

## Identity first, then authorization

Every principal that operates on a data platform needs *agency* — the ability to take
action — and agency starts with identity. A principal (a person or a machine) proves it
is who it claims to be, typically through an Identity Provider (IdP); that's
**authentication**. Deciding whether that principal may perform a given action — say,
read from a specific storage location — is a separate step: **authorization**.

Authorization is where storage tends to get hairy:

- Handing storage credentials (like access keys) directly to users bypasses
  authentication entirely.
- Access controls work as a binary switch at the bucket level, but don't scale to the
  path or file level.
- Access expressed in semantic terms (catalog / schema / table) is hard to keep in
  sync with physical storage as the estate grows.

This is where two more pieces come in: a securable called **grants**, and a
conceptually simple but surprisingly powerful pattern called **credential vending**.

## Grants and credential vending

A **grant** assigns a privilege to a principal — nothing more exotic than that:

```sql
GRANT CREATE CATALOG ON METASTORE TO engineering
```

**Credential vending** is what happens when that principal actually reaches for data.
Rather than holding a standing key, the client acquires a token from your IdP — outside
UC, fully owned by your org — to prove its identity to UC. It then asks UC for access
to a specific asset and receives a **downscoped token, valid for a limited time**, for
just the storage location where that asset lives. Two properties make this worth
adopting as the default:

- The client only ever proves *identity*; it never receives a credential with a large
  blast radius.
- A policy change propagates almost immediately — the longest delay is the lifetime of
  an already-vended token. No credential invalidation or rotation required.

## S3-compatible storage

Until now, a storage credential in open-source Unity Catalog was an AWS IAM role, and
a store on your own hardware had to pretend to be AWS to take part in credential
vending. Unity Catalog 0.8 makes any S3-compatible store a first-class citizen, so
MinIO, Ceph, SeaweedFS, RustFS, or Garage get the same handrail as Amazon S3.

It takes the same two primitives:

- An **`s3_compatible_access_key` credential** holds the store's access key pair.
  The secret is write-only, and the server encrypts it at rest. Add a `role_arn` and
  the server calls the store's Security Token Service (STS) for every vend, handing
  clients short-lived keys scoped to the path they asked for, never the stored pair.
  For a store without STS, leave the role out: by default the server then vends only
  the endpoint, and engines bring their own keys
  ([vend without STS](../../content/unitycatalog/how-to/031-s3-compatible-storage/index.md#vend-without-sts)).
- An **external location** names the store's `endpoint` next to the bucket URL, and
  whether requests put the bucket in the path (`path_style_access`), as most local
  stores expect. Because the endpoint lives on the location, one credential can serve
  buckets on several hosts.

When a client asks for access, the vend carries the endpoint, region, and addressing
style along with the keys, so engines like Spark and the Unity Catalog CLI configure
themselves per bucket. Amazon S3 and a store in your basement can sit side by side in
the same catalog.

Google Cloud Storage gains the same handrail in 0.8: a storage credential can hold a
service-account key, and the server vends downscoped GCS tokens from it. Keyless
credentials, where the server uses its own Google identity, aren't in 0.8.

## Try this at home

You can run all of this on a laptop. The docs ship `uc-local`, a Docker Compose
environment generated with [Trestle](https://github.com/open-lakehouse/trestle):
Unity Catalog, PostgreSQL for its metadata, and RustFS as the S3-compatible store,
with no gateway in front. Each service publishes its own port: Unity Catalog on
`8080`, RustFS's S3 API on `9000`.

```trestle uc-local
Clients on the host reach Unity Catalog on port 8080 and RustFS on port 9000; Unity Catalog keeps its metadata in PostgreSQL and its files in RustFS
```

Download the environment and start it (you need Docker and
[uv](https://docs.astral.sh/uv/)). Unity Catalog encrypts the secrets of the
credentials it stores, so give the server a
[credential encryption key](../../content/unitycatalog/how-to/030-credential-encryption-key/index.md) first:

```bash
curl -fsSL https://unitycatalog.io/docs/env/uc-local.tar.gz | tar -xz
cd uc-docs-env/uc-local
export UC_SERVER_CREDENTIAL_ENCRYPTION_KEY="$(openssl rand -base64 32)"
docker compose up -d --wait
```

::::journey
### Point the CLI at the server

The Unity Catalog CLI ships in the server image, so run it there. RustFS answers at
`http://s3.uc-local.localhost:9000`, a name that resolves inside the stack and on your
host alike.

```bash file=./snippets/try_storage.sh start=start:cli end=end:cli
```

### Create a bucket

The stack's own bucket is already registered, so make a fresh one with RustFS's
root keys. This is the last time you'll touch them by hand.

```bash file=./snippets/try_storage.sh start=start:bucket end=end:bucket
```

### Register the credential

Hand the key pair to Unity Catalog once. The role ARN turns on STS, so clients only
ever get short-lived keys scoped to a path.

```bash file=./snippets/try_storage.sh start=start:credential end=end:credential
```

### Register the external location

Point a location at the bucket and its endpoint. A local store answers on a single
host name, so `--path_style_access true` puts the bucket in the request path instead of
the default virtual-hosted style, which puts it in the host name
([why and when](../../content/unitycatalog/how-to/031-s3-compatible-storage/index.md#create-an-external-location)).

```bash file=./snippets/try_storage.sh start=start:location end=end:location
```

### Give a catalog managed storage

Set the catalog's storage root inside the location, and Unity Catalog lays out every
managed table and volume beneath it.

```bash file=./snippets/try_storage.sh start=start:catalog end=end:catalog
```

### Write and read through vended credentials

Create a table in the bucket, write sample rows, and read them back. The CLI holds
no storage keys: for each call it asks Unity Catalog for temporary credentials scoped
to the table's path.

```bash file=./snippets/try_storage.sh start=start:table end=end:table
```
::::

`uc table read` prints the rows back. To do the same from Python, run a store without
STS, or see every option a location takes, read
[Configure S3-compatible storage](../../content/unitycatalog/how-to/031-s3-compatible-storage/index.md).

## Summary: make the safe path the default

Use Unity Catalog to keep a registry of external locations and the credentials that
reach them, and you can meet your data and security teams' growing demand for secure,
governed access across the whole estate:

- Long-lived, powerful credentials stay contained in a single place.
- Users only ever use short-lived, downscoped credentials to reach tables and volumes.
- Managed storage keeps the on-disk layout well-structured — and it should be your
  default, not an afterthought.
- Since 0.8, all of this works the same on S3-compatible storage, in the cloud or
  on-prem.

Credential vending is one of three governance patterns I've argued for at the platform
level; if you want the theory behind *why* the catalog should vend rather than hand out
keys, see [Trust in your Open Lakehouse](../trust-in-your-open-lakehouse/). Then go
reach for the handrail: start `uc-local`, register your own bucket, and make vended,
downscoped access the default in your platform.
