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

<!--
Scaffolded 2026-12-18 from the #448 narrative decision: two posts. This one
is the architecture companion to uc-authorization, published on
unitycatalog.io too, so it stays UC-centric. Our Cedar PDP (breakwater
olai-pdp) appears as a demonstration project we build to explain and show the
patterns, not as a product or vendor recommendation. No Rust catalog server is
needed or shown; that work (unitycatalog-rs#47, mangrove#388) runs separately.
Supersedes the architecture half of the parked governed-lakehouse idea.
-->

## 1. Hook / thesis

Unity Catalog 0.8 lets you move the access decision, and there are four places
to put it: in UC, in a policy engine UC calls, at a gateway in front of UC as
well, or in a policy engine that also sees what the gateway knows. 0.8 gets you
the first three; the fourth needs request context UC doesn't send yet.

## 2. Audience

Architects and platform engineers running UC who have read (or skimmed)
`uc-authorization` and know UC grants and the catalog hierarchy. They know a
gateway and a policy engine exist; they don't have a vocabulary for combining
them, and don't know where grants end up in each combination.

## 3. Tone / voice

First person, opinionated, architecture register: diagrams and trade-offs, few
code samples. Stance: put the decision where the attributes are, and be honest
that the catalog is the only place that knows securables, so a gateway alone
is never enough. Our Cedar PDP is shown because we build it to demonstrate
these patterns; say that once, plainly ("a demonstration project, not a
product"), and treat OPA as the equal first example.

## 4. Key takeaways (draft)

- Four patterns: A (UC decides), B (UC asks a PDP), C (gateway and UC both
  enforce), D (the gateway contributes context to the decision).
- In B, the PDP's store owns the grants; UC's grant API keeps writing rows
  nobody reads.
- A gateway decides on routes and headers, the catalog on securables. C needs
  both.
- D is where policy gets interesting (network zone, workload, agent identity),
  and no Java catalog forwards request context today.

## 5. Outline

1. **Who decides, in one paragraph.** PEP/PDP/PIP; link
   `trust-in-your-open-lakehouse` instead of re-explaining. One LikeC4 view
   with the four patterns side by side.
2. **A: UC decides.** Short; links `uc-authorization` and E03.
3. **B: UC asks a policy engine** `[diagram]` `[code, once #449 lands]`. OPA
   with the example policy, then `olai-pdp`'s OPA route as the second engine:
   the same input, Cedar policies, the trusted listener because UC sends no
   credentials, principal mapping, groups from the PDP. Rests on
   breakwater#27 and `docs/pdp.md` at `olai-pdp-v0.0.2`.
4. **C: two PEPs** `[diagram]` `[code, once #449 lands]`. Envoy ext_authz per
   route, UC per securable; what each can and can't see. Rests on Trestle's
   `opa` module and trestle#484.
5. **D: context from the gateway** `[diagram]`. Strip, set, allowlist, decide.
   What UC 0.8 sends (nothing) and Polaris (static properties), what the PDP
   side already accepts (`olai-pdp` context mapping). Written as the next step,
   with no runnable sample and no Rust server.
6. **Where grants live** `[table]`. Per pattern; the "UC still writes native
   grants" consequence.
7. **Choosing a pattern** `[table]`. Pattern × what it needs × what it gives
   up × UC 0.8 support.

## 6. Source material

- *Code (cross-repo):*
  - `unitycatalog · docs/server/auth.md, server/.../auth/OpaInputBuilder.java, etc/conf/opa-example.rego · v0.8.0`: pattern B on the UC side.
  - `breakwater · docs/pdp.md, crates/pdp/src/http.rs, crates/pdp/policies/unitycatalog-opa/ · olai-pdp-v0.0.2`: the OPA route, namespace, trusted listener, principal mapping (breakwater#26 decisions, PR #27 `33ab2e2d`).
  - `trestle · crates/stack-topology/src/catalog/baseline.rs (opa module), templates/modules/unity-catalog-oss/server.properties.jinja`: today's ext_authz module and UC's disabled authorization.
  - `luminescent-lakehouse · crates/authz-neon`: the hosted PDP (OPA route pending #252).
- *Prior art (ours):* `trust-in-your-open-lakehouse` (the vocabulary),
  `uc-authorization` (the 0.8 facts), `cross-repo-abac` (policy carried into
  the engine; this post stops at the catalog), `one-pdp-three-decisions` (the
  same PDP for tool calls and work; links back here for "data").
- *External refs:* Envoy `ext_authz` filter docs; OPA data API; Apache Polaris
  OPA authorizer and apache/polaris#5925 (static context properties); NIST SP
  800-162 / 800-207 for the PEP/PDP vocabulary.

## 7. Call to action

Pick the pattern that matches where your attributes live, and run it in the
Trestle environment for that pattern (once #449 ships).

## 8. Publishing target / format

`[unitycatalog, openlakehouse]`, with unitycatalog.io as the primary, after
`uc-authorization`. Diagrams as LikeC4 views in
`architecture/model/views/blog-views.likec4`. Ships when B and C are runnable
(#449); D stays described.

## 9. Verification / accuracy notes

- Re-read the support facts (UC 0.8, Polaris) when drafting; the #448 matrix is
  the working record, not a source to cite.
- B and C sections get tested snippets only from #449's environments. Until
  then, no API or CLI samples.
- Every `olai-pdp` claim is pinned to `olai-pdp-v0.0.2` (or the release the
  environments pin).
- Don't name any upstream ask until #451 has validated it.

## 10. Open questions / risks

- Disclosure: `olai-pdp` is our demonstration project; the post must not read
  as a product pitch on unitycatalog.io. Have a UC maintainer review it.
- Hosted PDP (luminescent#252): show it in B, or keep B to the container?
- Whether D gets a runnable sample later, once a catalog forwards context
  (tracked separately from this post).
