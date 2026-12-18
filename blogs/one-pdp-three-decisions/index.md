---
title: One PDP, three decisions
slug: one-pdp-three-decisions
status: idea
tags: [governance, agents, unity-catalog, rust]
series: Trust for Agents
series_order: 7
author: Robert Pack
target: openlakehouse
post_type: deep-dive
audience: Platform and security engineers who run agents against governed data and want one policy model for data access, tool calls and automated work.
summary: The Cedar PDP that decides Unity Catalog access also decides an agent's tool calls and a factory's work, over the same attested identities.
---

**Thesis:** agents need governance on three kinds of decision: what data they
may touch, which tools they may call, and what work they may do. Use one policy
engine for all three, over one identity layer, and a rule like "after reading
confidential data, no external tools" becomes writable and checkable.

## The three decisions

1. **Data.** UC 0.8's OPA authorizer calls breakwater's Cedar PDP through its
   OPA-compatible route. See `uc-authorization` for the 0.8 contract and
   `catalog-pdp-patterns` for the patterns.
2. **Actions.** Omnigent asks the PDP before a tool call. A session fact store
   records what the session has read, so policies can depend on it.
3. **Work.** The agentic factory authorizes plan approval and dispatch through
   its Cedar schema and authorize seam, at the scale of many runs.

## Identity underneath

- SVIDs from `trusted-lakehouse` as principals; an agent acting for a user
  carries both identities, and the decision log shows both.
- Attribution versus plain token acquisition: a bearer token says who got it,
  not who's acting.

## Build status (re-check at draft time)

- Built: the PDP with its OPA route, the factory's Cedar schema and authorize
  seam.
- Building with the factory: the Omnigent ↔ PDP integration.
- Building in Trestle: workload identity and mTLS.

## Demo

Casper's agent reads a confidential table, then tries an external tool and is
denied. The decision log names the agent, the user it acts for, and the fact
that tripped the rule.

## Cross-links

- `trust-in-your-open-lakehouse` (vocabulary), `trusted-lakehouse` (identity),
  `agentic-factory` (work at scale), `omnigent-agent-scoping` (who an agent acts for).
