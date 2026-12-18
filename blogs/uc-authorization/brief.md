---
title: "Unity Catalog 0.8: finer privileges, movable ownership, and an external policy engine"
slug: uc-authorization
status: idea
tags: [unity-catalog, governance]
series: Trust for Agents
series_order: 2
author: Robert Pack
target: [unitycatalog, openlakehouse]
post_type: deep-dive
audience: Platform engineers running OSS Unity Catalog who know GRANT and the catalog hierarchy, and want to know what 0.8 changes about who may do what.
summary: Unity Catalog 0.8 adds BROWSE, MANAGE and three more privileges, ownership transfer, audit records, and an OPA hook that moves access decisions out.
---

<!--
Scaffolded 2026-11-27 from a sweep of unitycatalog/unitycatalog main since 0.7
branched (894d1aeb, 2026-10-05). Re-pinned 2026-12-15 to the release tag
v0.8.0 (9b024ca1, 2026-12-10, on branch-0.8); every fact was re-read there.
The facts are collected in index.md. Narrative settled 2026-12-18 (#448):
this is the UC 0.8 release post, about UC Java at v0.8.0 only. It needs no
Rust server and doesn't present our Cedar PDP; patterns A–D and the Cedar
PDP live in the companion post catalog-pdp-patterns. Companion posts: unity-catalog-storage (the storage half of
0.8) and uc-open-sharing.
-->

## 1. Hook / thesis

0.8 is the release where OSS Unity Catalog's access model becomes something you
can run in production: privileges checked against object types, strict checks
by default, ownership that moves, and an audit trail. It also lets the access
decision leave the server, over a small HTTP contract that any policy engine
can answer.

## 2. Audience

Platform and security engineers who operate or evaluate OSS UC. They know
`GRANT`, catalogs, schemas and credential vending (link E02/E03 rather than
re-explain). They don't know the 0.8 privilege matrix, the strict-checks
migration, or how the OPA hook works.

## 3. Tone / voice

First person and opinionated. The stance: an external decision point is the
right direction, but 0.8's seam is only half open:
- the provider is a closed `casbin|opa` switch;
- grants keep going to UC's tables even when OPA decides;
- the decision call carries no groups, no credentials and no request context.

Say so plainly; don't oversell. Vendor-neutral: OPA is the engine UC ships an
example for; any engine that answers the contract can decide. Our own stack
appears only as the one-line pointer to `catalog-pdp-patterns`.

## 4. Key takeaways (draft)

- Five new privileges: `BROWSE`, `MANAGE`, `READ METADATA`, `WRITE VOLUME`,
  `CREATE MODEL VERSION`. Grants are now validated against object types.
- Stricter checks are on by default. For example, `MODIFY` no longer stands in
  for `SELECT` on metadata. A temporary flag keeps the old rules while you
  migrate.
- Ownership transfer works through `PATCH owner` on every securable.
- Audit records: credentials issued, permission changes, cleanup queued, through
  a pluggable `AuditSink`.
- OPA mode: UC asks an external engine about each leaf privilege over a small
  HTTP/JSON contract, fails closed, and keeps writing grants the engine never
  sees.

## 5. Outline

1. **What 0.8 changes about access.** The answer-first summary and TL;DR.
   Rests on the whole of index.md.
2. **The new privileges and what each unlocks** `[table]`. BROWSE discovery,
   MANAGE delegation, READ METADATA, WRITE VOLUME, CREATE MODEL VERSION. Rests
   on auth.md ("Valid privilege grants", "MANAGE", "Discover objects with
   BROWSE") and #2091, #2084–#2088, #2014. Links E03 for the object-type table
   instead of restating it.
3. **Stricter by default.** `strict-privilege-checks`, what breaks for existing
   grants and clients, and table-credential rules. Rests on #2014–#2018, #2023.
4. **Ownership and audit.** Transfer semantics, the cache-reload caveat and
   `policy-refresh`, audit records and sinks. Rests on #2149, #2121, #2028–#2030
   and configuration.md "Audit records". Links E11 "Who decides access, and the
   record of it" (`explanation/deployment-patterns`).
5. **Taking the decision out of the server** `[code]`. The input document,
   `result.allow`, one request per leaf privilege, fail-closed 503, what stays
   in UC, grants under OPA, SCIM's metastore `OWNER` check. Rests on
   `OpaInputBuilder`, `OpaAuthorizer`, `opa-example.rego` and auth.md "OPA
   authorization"; the code sample is a recorded input and the matching rego
   rule (see §9).
6. **The seam is the wire.** The closed `casbin|opa` enum and the generic
   `UnityCatalogAuthorizer` interface versus the open contract: any HTTP
   service that answers `result.allow` can decide. One closing line points to
   `catalog-pdp-patterns` for where else the decision can live. Rests on
   `ServerProperties.java`, `UnityCatalogServer.java` (`initializeAuthorizer`).
7. **Token hygiene, briefly.** Logout revokes tokens, no admin token file,
   RS512, the signing key file, CSRF. Rests on #1781, #2082, #2081, #2389,
   #2392, #1994.
8. **What's still missing.** No groups and no service principals (SCIM groups
   and the external-IdP work are drafts aimed at 0.9, #2327); no bearer or
   context on the decision call; grants the engine ignores. Rests on "Not in
   0.8" in index.md. Mention no upstream ask until #451 has validated it.

## 6. Source material

All `unitycatalog` pointers are at the tag `v0.8.0`:

- `unitycatalog · docs/server/auth.md · v0.8.0`: OPA authorization,
  permission-check migration, valid privilege grants, MANAGE, BROWSE,
  ownership transfer, table credential permissions, multi-instance policy
  refresh.
- `unitycatalog · docs/server/configuration.md · v0.8.0`: "Audit records".
- `unitycatalog · server/src/main/java/io/unitycatalog/server/auth/UnityCatalogAuthorizer.java · v0.8.0`:
  the authorizer interface.
- `unitycatalog · server/src/main/java/io/unitycatalog/server/auth/OpaAuthorizer.java`,
  `OpaInputBuilder.java · v0.8.0`: the OPA call and the input document.
- `unitycatalog · server/src/main/java/io/unitycatalog/server/UnityCatalogServer.java · v0.8.0`
  (`initializeAuthorizer`): how the provider is chosen.
- `unitycatalog · server/src/main/java/io/unitycatalog/server/utils/ServerProperties.java · v0.8.0`:
  `server.authorization.provider` enum `casbin|opa`.
- `unitycatalog · etc/conf/opa-example.rego · v0.8.0`: the example policy.
- PRs:
  - OPA: #2077 `4b2c35e4`, #2078 `d5f78591`, #2110.
  - Privileges: #2091 (API), #2084 `f2585c00`, #2085 `d5237a4d`,
    #2086 `46daf40d`, #2087 `a9c956e6`, #2088 `c7242ae9`.
  - Ownership: #2149 `a94bd66c`, plus #2313.
  - Strictness: #2016 `5e4e3d76`, #2023 `49170d20`, #2014 `8dfad7aa`,
    #2017, #2018, #2015.
  - Audit: #2028 `1459dcbd`, #2029 `36f7e3ce`, #2030 `039ca890`.
  - CSRF: #1994 `45320ad5`.
  - Tokens and keys: #2387 `2fb2d1c2` (permissions update validated whole),
    #2389 `80b1c5e1` and #2392 `7a3c269b` (signing key), #1781 `a25cec04`
    (logout revokes tokens), #2082 `77e2bbc9` (no admin token file), #2037
    `a667aa8f` (client token exchange).
  - Not in 0.8.0: groups #2208–#2210 and external IdP #2196–#2207 (open
    drafts); #2386 (main only, `d33abfb7`, merged 2026-12-07); #2201 (draft).
- Roadmap: unitycatalog/unitycatalog#2327 (open) now plans 0.9 as
  "Interoperability and identity".
*Prior art (ours):*
- `blogs/trust-in-your-open-lakehouse/`: governance patterns.
- `blogs/cross-repo-abac/`: policy across services.
- `blogs/catalog-pdp-patterns/` (idea): the companion. Patterns A–D on UC,
  with our Cedar PDP as the demonstration engine. This post links it once, in
  §6.

This post is the UC-0.8-specific, product-level piece. Link the companion for
the architecture argument. Docs to link, not restate: E03
`explanation/003-uc-basics` (privilege table, MANAGE, BROWSE) and E11
`explanation/005-deployment-patterns` ("Who decides access", whose TODO
links this post once it's published).

## 7. Call to action

Turn on authorization with strict checks on a 0.8 server and audit your grant
scripts against the object-type table. Optionally, point UC at OPA with the
example policy.

## 8. Publishing target / format

`[unitycatalog, openlakehouse]`, with unitycatalog.io as the primary and the
openlakehouse.io copy canonical to it, like the storage post. The strategy
(`STRATEGY-2027Q1.md`) ships it with the UC 1.0 release set. If 1.0 is tagged
before this post is ready, re-pin, or add a short "what changes in 1.0" note.

## 9. Verification / accuracy notes

- Every claim in index.md is read from code or docs at `v0.8.0`, not run.
  Verify §5 by hand before drafting it: a 0.8 server with
  `server.authorization=enable`, `provider=opa` and a decision URL pointing at
  `opa run --server` with `etc/conf/opa-example.rego`. Record one input that
  gets an allow and one that gets a deny, and keep the transcript under
  `snippets/` with a `Verified:` header. No Trestle environment turns
  authorization on yet (#449), so this is a hand check, not a docs script.
- The strict-checks flag is documented as temporary; re-check it at each
  release.
- Groups: resolved for 0.8. None of #2208–#2210 is in the tag, so the post says
  plainly that 0.8 has no groups.
- Keep the post in agreement with our docs, and re-check when either side
  changes:
  - E03 `explanation/003-uc-basics`, "Ownership and privileges" (the
    object-type table the post links instead of restating) and "Principals and
    users" (no groups, `bin/uc-admin-token`).
  - R01 `reference/001-features-and-limitations`, "Identity and access" rows
    Authorization, Audit records, Groups, and Ownership and privileges. R01 is
    `private`, so the post never links it; it's the cross-check record only.

## 10. Open questions / risks

- **Grants under OPA.** UC's grant API writes native records that OPA ignores.
  The post says so plainly in §5 and in §8; it doesn't recommend a sync.
- **UC 1.0 timing** (see §8).
- **Strict-checks flag** is temporary; if 1.0 removes it, §3 changes.
- Disclosure: Databricks-authored post about Databricks-originated OSS.
