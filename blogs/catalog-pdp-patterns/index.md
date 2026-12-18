---
title: "Who decides? Four places to put the access decision behind Unity Catalog"
slug: catalog-pdp-patterns
status: idea
tags: [unity-catalog, governance]
series: Trust for Agents
series_order: 3
author: Robert Pack
target: [unitycatalog, openlakehouse]
post_type: deep-dive
audience: Architects running Unity Catalog who know its grants and want to choose whether UC, a policy engine or a gateway decides access.
summary: Unity Catalog can decide access itself, ask a policy engine, share enforcement with a gateway, or take context from it. What 0.8 supports, and what's next.
---

# Who decides? Four places to put the access decision behind Unity Catalog

_Fact collection, not a post yet. Each fact is tagged **[read]** (read in code
or docs at the cited ref, not run), **[built]** (shipped in our demonstration
stack at the cited release), **[to build]** (tracked in a #448 sub-issue), or
**[not in 0.8]**. The angle and outline are in `brief.md`. The UC 0.8 facts
themselves live in [`uc-authorization`](../uc-authorization/index.md); link
them, don't repeat them._

## The roles

- **[read]** PEP (enforces), PDP (decides), PIP (supplies attributes), PAP
  (administers policy). `trust-in-your-open-lakehouse` introduces them; this
  post uses them without re-deriving.

## A. UC decides from its own grants

- **[read]** The default, `server.authorization.provider=casbin`: UC is PEP,
  PDP and PIP at once; grants are rows the permissions API writes (UC
  `docs/server/auth.md` at `v0.8.0`; E11 "Native grants or an external policy
  engine").

## B. UC asks a policy engine

- **[read]** With `provider=opa`, UC stays the PEP and becomes a client of an
  external PDP over the OPA data API: one POST per leaf privilege, answer
  `result.allow`, fail closed (see `uc-authorization`, "OPA").
- **[read]** The contract is the seam, not the enum: any HTTP service that
  answers it can decide.
- **[read]** Where grants live: UC keeps writing native grants the PDP never
  sees. The PDP's own store (its PIP) is the source of truth in this pattern.
- **[built]** Our demonstration PDP: breakwater's `olai-pdp`, a Cedar PDP. Its
  OPA-compatible route shipped in `olai-pdp-v0.0.2`
  (open-lakehouse/breakwater#27, `33ab2e2d`, closing breakwater#26):
  - `POST /v1/data/{*package}` takes `{input}`, answers `{"result":{"allow":bool}}`;
    the package is only logged.
  - Privilege-level namespace `UnityCatalogOpa`: actions are UC privileges,
    resource `parents` become Cedar ancestors, ids are full names
    (`analytics.reports.orders`) with UC's UUID kept as `uc_id`. Reference
    policies ship in `crates/pdp/policies/unitycatalog-opa/`.
  - Caller auth for UC, which sends no credentials: a trusted listener bound to
    one caller (`PDP_TRUSTED_CALLER`, `PDP_TRUSTED_HOST`, `PDP_TRUSTED_PORT`),
    authenticated by the network. No secret in the URL.
  - Principals: `external_id` when it names a known user, else a verified
    `email`, else deny. UC's own `principal.id` is not used.
  - Groups come from the PDP's `authz.memberships`, which fills UC 0.8's
    missing groups. Privileges come from `authz.grants` and inherit down
    `parents`.
- **[to build]** The same PDP hosted as a Neon Function
  (open-lakehouse/luminescent-lakehouse#252); a bearer is added on UC's egress
  side, UC unchanged.
- **[to build]** A Trestle environment rendering UC OSS with `provider=opa`
  against OPA and against `olai-pdp` (open-lakehouse/trestle#484,
  open-lakehouse/docs-factory#449). Trestle's `unity-catalog-oss` module
  hard-codes `server.authorization=disable` today.

## C. A gateway and UC both enforce

- **[read]** Envoy `ext_authz` asks a PDP per route before forwarding; UC then
  enforces object-level checks with A or B. Two PEPs, possibly one PDP.
- **[read]** Trestle's `opa` module serves Envoy ext_authz gRPC on `:9191`,
  with rego over `input.attributes.request.http`
  (trestle `catalog/baseline.rs`); it isn't wired to a UC environment yet.
- **[read]** The gateway sees routes and headers, not securables: it can't do
  UC's object checks, and UC can't see what the gateway decided.
- **[to build]** Runnable two-PEP environment (trestle#484, docs-factory#449).

## D. The gateway contributes context

- **[read]** The gateway strips a header prefix on ingress, sets trusted
  context headers, and the catalog lifts an allowlist of them into the
  decision context, so a policy can decide on, say, network zone or client
  workload.
- **[read]** UC 0.8 can't do this: the decision call carries no headers, no
  credentials and no context (`OpaInputBuilder.java` at `v0.8.0`). Apache
  Polaris, the reference we checked, sends `context{request_id,realm,properties}`,
  where `properties` are static operator config (apache/polaris#5925), not
  per-request values. No Java catalog forwards request context today.
- **[built]** `olai-pdp`'s OPA route already maps `input.context` onto the
  declared Cedar context record; undeclared keys are dropped, so the schema is
  the allowlist (breakwater#26, decision 5).
- **[not in 0.8]** The UC-side ask (a header/context allowlist into
  `input.context`) is held in docs-factory#451 until it's validated. Don't
  name it as a proposal until then.

## Where grants live, per pattern

- **[read]** A: UC's native store. B with OPA: OPA's `data` (the example policy
  reads `data.grants`). B with `olai-pdp`: `authz.grants`. UC's grant API keeps
  writing native rows in B, which nobody reads unless you switch back to A.
