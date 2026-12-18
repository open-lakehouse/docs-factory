---
title: The agentic context stack
slug: agentic-context-stack
status: idea
tags: [agents, lakehouse, unity-catalog, ontology, governance]
series: The Agentic Context Stack
series_order: 1
author: Robert Pack
target: [openlakehouse, unitycatalog]
post_type: essay
audience: Platform and AI engineers wiring agents to a lakehouse, who know catalogs and MCP and keep pasting business context into prompts.
summary: An agent is only as good as its context, and a lakehouse holds most of a business's. Expose it in governed layers, and deliver only the slice a task needs.
---

**Thesis:** context engineering is mostly a lakehouse problem. A business's
context already lives in the lakehouse: its data, the metadata that describes
it, the semantics people agreed on, and the procedures and tools to act on
them. Each of those is a layer an agent can reach through an open interface.
Each needs governing, because context is data. And precision matters more than
volume: the agent should get the slice a task needs, no more.

**Framing: the four Cs.** Open with why context is the C that matters most.
It closes the gap between a model's general intelligence and a business's
actual tasks. Then name the other three as the conditions for it to pay off:
**control** over what agents read and do, **choice** of model provider, and
managed **cost**. One paragraph each, linking out: control to Trust for Agents,
choice and cost to `right-model-right-task`. The rest of the post stays on
context. The cost link is also a context argument, since a precise slice costs
fewer tokens than everything.

## The layers

1. **Data.** Tables in open formats, read through embeddable engines and SQL
   endpoints. Formats become agent-ready mostly through their clients: kernels,
   catalog-managed commits, engines an agent can run in its own process
   (DuckDB, DataFusion) or call (Flight SQL).
2. **Metadata.** The catalog's names, comments, tags and Iceberg REST Catalog
   labels, plus lineage. A first contextualization the agent gets for free.
3. **Semantics.** Metric views and the ontology: definitions people agreed on,
   curated and cited. See `uc-ontology-agents`.
4. **Procedures and tools.** Instructions, skills, UC functions and MCP
   servers. The ontology is a special case: a governed context source that
   is itself served as MCP.

**Across all layers:** who may read which context (domain and page
permissions, grants on functions and skills), and how it's delivered
precisely (progressive disclosure in skills, task-shaped CLI verbs, search
that handles synonyms).

## Running example

Casper's Kitchens: one question ("on-time delivery rate per kitchen") traced
through every layer, from the table to the metric view to the ontology page
to the tool the agent calls.

## Model hooks

- `lakehouse.ontology` (E15), metric views, functions, `agentSkill` asset kind,
  the catalog's MCP surface.
- A view of the layers built from the model, so the diagram is the model.

## Cross-links

- Trust for Agents: governed context is a policy decision about an identity.
- Choice and Cost: `right-model-right-task` (any provider, per-task models,
  budgets).
- Open Formats for Agents, the layer-1 deep dives this post links out to:
  `kernel-becomes-tree` (one protocol implementation in every runtime,
  including the JVM through the Unified Kernel), `parquet-is-engine-territory`
  (the engine owns the bytes) and `parquet-for-genai` (files, vectors,
  column updates and indexes for GenAI data).

## Open questions

- One opener, or an opener plus a short post per layer that isn't already
  covered by a how-to?
- Do layers 1 and 2 need their own diagram, or does one stack diagram carry
  the post?
