---
title: Your architecture is an ontology
slug: architecture-ontology
status: idea
tags: [ontology, unity-catalog, agents, lakehouse]
series: The Agentic Context Stack
series_order: 5
author: Robert Pack
target: [openlakehouse, unitycatalog]
post_type: how-to
audience: Architects and platform engineers who keep an architecture model (C4, LikeC4) and want agents to answer questions from it.
summary: We emit our LikeC4 lakehouse model into the Unity Catalog ontology as Turtle, so any agent can ask the catalog what works with what and get cited answers.
---

**Thesis:** an architecture model is already an ontology. Its element kinds are
classes, its relationship kinds are typed relationships, and its descriptions
are definitions. Emit it into the catalog's ontology, and every agent can ask
the catalog "which engines can append to a managed table, and where's the
proof?" instead of reading the docs.

## Mapping (to check against the model at draft time)

- Element kinds (`capability`, `concern`, `openSpecification`, `asset`,
  `implementation`, `person`) → typed class pages.
- Relationship kinds (`implements`, `consumes`, `governs`, `realizes`,
  `registeredIn`, …) → relationship pages.
- Elements → pages, with descriptions as bodies. The glossary → snippets.
- A docs page's `explains:` element → links between the page and its concept.
- Compatibility journeys → the evidence the agent cites.
- At 2026-12-17: 97 elements, 6 element kinds and 244 relations in
  `architecture/dist/model.json`.

## Pipeline

model.json → Turtle → `uc-knowledge-import-rdf --publish` → the `uc-ontology`
stack → an Omnigent agent over the catalog's MCP. Ships with a docs page
alongside the post. The emitter is build work tracked in
`STRATEGY-2027Q1.md`.

## Why it matters

- Dogfood: the ontology on real, non-toy data we maintain.
- Portability in practice: RDF in, Turtle export out.
- It may replace the bespoke lakehouse MCP design (`docs/design/lakehouse-mcp.md`)
  with the catalog's standard one. Decide before drafting.

## Open questions

- A CI-run `docsnip` emitter, or a one-off script for the post?
- Which questions does the demo agent answer, and which does it refuse
  because the model doesn't cover them?
