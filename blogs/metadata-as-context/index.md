---
title: Metadata is the first context
slug: metadata-as-context
status: idea
tags: [unity-catalog, iceberg, agents, data-lineage, ontology]
series: The Agentic Context Stack
series_order: 4
author: Robert Pack
target: unitycatalog
post_type: how-to
audience: Data engineers who maintain table comments and tags in Unity Catalog and want agents to use them.
summary: Comments, tags, Iceberg REST labels and lineage are context an agent gets for free, and the ontology's snippet generator turns them into search results.
---

**Thesis:** before anyone writes an ontology, the catalog already describes the
business. Table and column comments, tags, Iceberg REST Catalog labels and
lineage are a first contextualization layer. Good metadata is cheap context,
and the ontology's snippet generator turns it into something an agent can
search.

## Scope

- What an agent learns from the catalog alone: names, comments, tags, and
  which tables feed which (lineage).
- Iceberg REST Catalog labels: what the proposal adds and how it lines up
  with UC tags. Verify its status at draft time.
- The snippet generator on the ontology branch: table comments, column
  comments and metric-view measures become snippets through an admin-created
  source.
- Lineage as context: headwaters' column-level lineage answering "where did
  this number come from" for an agent.
- Casper's tables, before and after their comments are fixed. Same question,
  better answer.

## Verification notes

- The snippet generator is in the OSS proposal. Check that it's on the branch
  or in the 0.9 tag before the post claims it.
- Absorbs the lineage-as-context half of `observable-lakehouse`.

## Cross-links

- `agentic-context-stack` (layer 2), `uc-ontology-agents` (layer 3).
