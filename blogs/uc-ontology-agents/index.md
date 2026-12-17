---
title: One business, one meaning, any agent
slug: uc-ontology-agents
status: draft
tags: [unity-catalog, agents, ontology]
series: The Agentic Context Stack
series_order: 2
author: Robert Pack
target: [unitycatalog, openlakehouse]
post_type: how-to
audience: Platform and AI engineers who run agents against Unity Catalog OSS and know MCP, but haven't used the ontology branch.
summary: Unity Catalog's open ontology gives every MCP agent the same business definitions. We run it with Omnigent on one Trestle stack, wiki to curated page.
---

# One business, one meaning, any agent

_Notes, not a post yet. The angle, outline, and sources are in `brief.md`; the
concept reference is the draft explanation page E15
(`content/unitycatalog/explanation/009-ontology`). Everything below is from
`unitycatalog/unitycatalog@ontology` at `6443f5a` and the `uc-ontology` stack,
and is re-read when the ontology ships in a release._

## What the post shows

- One stack (`envs/uc-ontology`): the Unity Catalog server built from the
  ontology branch, Omnigent with an agent host, simulated S3, and PostgreSQL
  for Omnigent. Models come from a Databricks workspace's serving endpoints, or
  from provider keys.
- Casper's Kitchens knowledge goes in two ways:
  - a wiki, synced into snippets with `uc-knowledge sync markdown_folder`;
  - a Turtle ontology (Kitchen, Order, Driver, Delivery, *cooked at*), imported
    as published typed pages with `uc-knowledge-import-rdf --publish`.
- An Omnigent agent whose only knowledge tool is the catalog's MCP endpoint,
  `/api/2.1/unity-catalog/mcp/ontology`. In the first verified run, it:
  - searched and read the ontology;
  - cited the *On-time delivery* snippet;
  - called `ontology_submit_feedback`;
  - said where the ontology had no answer.
- The loop closes: a user teaches a rule, the agent drafts a page with
  `ontology_create_page`, a curator publishes it, and the rerun agrees.

## Found while building it

- Search matches a record only when it contains every keyword. The agent missed
  the *cooked at* relationship page after searching "order kitchen", so
  synonyms and short queries matter.
- The preview build carries no PostgreSQL schema-upgrade files for the ontology
  migrations, so the stack keeps UC's metadata in H2.
- Omnigent passes `${VAR}` in an uploaded agent's MCP `url` to the runner
  unexpanded. The agent names the in-stack URL instead.
