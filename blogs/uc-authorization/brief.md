---
title: "Unity Catalog 0.8: finer privileges, movable ownership, and an external policy engine"
slug: uc-authorization
status: idea
tags: [unity-catalog, governance]
author: Robert Pack
post_type: deep-dive
audience: Platform engineers running OSS Unity Catalog who know GRANT and the catalog hierarchy, and want to know what 0.8 changes about who may do what.
summary: Unity Catalog 0.8 adds BROWSE, MANAGE and three more privileges, ownership transfer, audit records, and an OPA hook that moves access decisions out.
---

<!--
Scaffolded 2026-11-27 from a sweep of unitycatalog/unitycatalog main since 0.7
branched (894d1aeb, 2026-10-05). Re-pinned 2026-12-15 to the release tag
v0.8.0 (9b024ca1, 2026-12-10, on branch-0.8); every fact was re-read there.
The facts are collected in index.md; the angle and outline get settled in
dedicated sessions. Companion posts: unity-catalog-storage (the storage half of
0.8) and uc-open-sharing.
-->

## 1. Hook / thesis

Working thesis, to be settled: 0.8 is the release where OSS Unity Catalog's
access model becomes something you can run, not just demo. It has
Databricks-shaped privileges, ownership that can move, and an audit trail. It
also lets you take the access decision out of the server entirely and give it
to a policy engine you already run.

## 2. Audience

Platform and security engineers who operate or evaluate OSS UC. They know
`GRANT`, catalogs, schemas and credential vending (link E02/E03 rather than
re-explain). They don't know the 0.8 privilege matrix, the strict-checks
migration, or how the OPA hook works.

## 3. Tone / voice

First person and opinionated. The stance to test: an external decision point is
the right direction, but 0.8's seam is only half open:
- the provider is a closed `casbin|opa` switch;
- grants keep going to UC's tables even when OPA decides;
- 0.8 ships no groups; identity is on the 0.9 roadmap (#2327, open).

Say so plainly; don't oversell.

## 4. Key takeaways (draft)

- Five new privileges: `BROWSE`, `MANAGE`, `READ METADATA`, `WRITE VOLUME`,
  `CREATE MODEL VERSION`. Grants are now validated against object types.
- Stricter checks are on by default. For example, `MODIFY` no longer stands in
  for `SELECT` on metadata. A temporary flag keeps the old rules while you
  migrate.
- Ownership transfer works through `PATCH owner` on every securable.
- Audit records: credentials issued, permission changes, cleanup queued, through
  a pluggable `AuditSink`.
- Token hygiene: logout revokes tokens, and the admin token is no longer
  written to `etc/conf/token.txt` (use `bin/uc-admin-token`).
- OPA mode: UC asks an external engine about each privilege over a small
  HTTP/JSON contract. Any engine that speaks it can decide. Our Cedar PDP is
  the test case (open).

## 5. Outline (placeholder; refine in a dedicated session)

1. **What 0.8 changes about access.** The answer-first summary.
2. **The new privileges and what each unlocks** `[table]`. BROWSE discovery,
   MANAGE delegation, READ METADATA, WRITE VOLUME.
3. **Stricter by default.** The `strict-privilege-checks` migration, and what
   breaks for existing grants and clients.
4. **Ownership and audit.** Transfer semantics, audit records and sinks.
5. **Taking the decision out of the server** `[code]`. The OPA contract: input
   document, `result.allow`, fail-closed. What stays in UC.
6. **Bring your own PDP?** The Cedar experiment. Depends on the open questions
   in §10.
7. **What's still missing.** 0.8 has no groups and no service principals; the
   SCIM groups and external-IdP work are drafts aimed at 0.9.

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
- Cedar PDP (the BYO-PDP experiment):
  - `breakwater · docs/pdp.md, crates/pdp/src/http.rs`: `olai-pdp`.
  - `trestle · crates/olai-auth/src/authz/wire.rs`: the wire API.
  - `mangrove · crates/server/cedar/UnityCatalog.cedarschema`: the operation-level UC namespace.
  - `luminescent-lakehouse · crates/authz-neon`: the deployed PDP and its policies.

*Prior art (ours):*
- `blogs/trust-in-your-open-lakehouse/`: governance patterns.
- `blogs/cross-repo-abac/`: policy across services.
- `blogs/governed-lakehouse/` (idea): decision and enforcement points across
  the stack.

This post is the UC-0.8-specific, product-level piece. Link to those posts for
the architecture argument.

## 7. Call to action

Turn on authorization with strict checks on a 0.8 server and audit your grant
scripts against the object-type table. Optionally, point UC at OPA with the
example policy.

## 8. Publishing target / format

`unitycatalog` (primary). Possibly cross-post to `openlakehouse` if the Cedar
section lands. Time it with the 0.8 release, next to the storage post.

## 9. Verification / accuracy notes

- Every claim in index.md is read from code or docs at `v0.8.0`, not run.
  Run the OPA example (`opa run` + `etc/conf/opa-example.rego`) on a 0.8
  server before publishing.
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

- **Cedar PDP integration path.** Options:
  - an OPA-compatible route on `olai-pdp` (breakwater);
  - a sidecar adapter;
  - an upstream UC change (request headers on the decision call, or a neutral
    HTTP/AuthZEN authorizer).

  Decide in a dedicated session, and check that the principal maps onto UC's
  (UUID, email, `external_id`).
- **Grants under OPA.** UC's grant API writes native records that OPA ignores.
  How do we tell readers where grants live?
- Do our Trestle environments need an OPA (or PDP) module to make the post
  runnable? This ties to the Trestle 0.8 environment work.
- Disclosure: Databricks-authored post about Databricks-originated OSS.
