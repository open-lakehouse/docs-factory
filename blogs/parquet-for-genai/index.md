---
title: Parquet and open table formats for GenAI workloads
slug: parquet-for-genai
status: idea
tags: [file-formats, table-formats, iceberg, delta-lake, agents]
series: Open Formats for Agents
series_order: 3
author: Robert Pack
target: openlakehouse
post_type: essay
audience: Data and ML engineers storing embeddings, documents and media next to tables, who want to know what Parquet and the table formats now do for those workloads.
summary: Files, vectors, cheap column updates and secondary indexes are landing in Parquet and the table formats, making them a substrate for GenAI data.
---

**Thesis:** GenAI workloads don't fit the classic analytics shape: wide rows of
media and documents, embeddings that get recomputed, columns added and
rewritten as models change, and lookups by key or by similarity rather than by
scan. The format work landing now meets them in Parquet first and then in the
table formats above it. Open formats become the substrate for an agent's data,
not just its analytics.

## Scope

Each item lands in Parquet or its writers first, then makes its way up into
Delta and Iceberg. For each one, say where it stands, pinned to a source.

- **The FILE type.** Unstructured files as first-class table data: a column
  references a governed file (in a volume) instead of copying its bytes into a
  row. What the type records, and how engines read through it. *Was the
  `file-type` idea folder.*
- **Efficient column updates.** Rewriting one column (a new embedding, an
  enrichment) without rewriting whole files, from Parquet up to the formats.
  Iceberg v4 column updates is the published reference point.
- **The vector type.** Embeddings as a real type instead of a fixed-size
  binary or a list of floats.
- **Parquet improvements for agentic workloads.** Collect the ones that matter
  (page-level access, metadata size, wide schemas, CDC-style deduplication for
  re-uploaded datasets) and say why each matters to an agent's reads.
- **Secondary indexes.** Proposed for Apache Iceberg: lookups that a min/max
  scan can't serve. The furthest-out item; frame it as a proposal.

## Outbound links

- `parquet-is-engine-territory` (why these features belong to the engine).
- On openlakehouse.io: "Embeddings Get a Real Vector Type in the Open
  Lakehouse", "Apache Iceberg v4 Column Updates", "All About Iceberg's File
  Format API", and the dashcam-to-GPU multimodal series.
- Back to `agentic-context-stack` (layer 1).

## Verification notes

- Every item is moving. Pin each claim to a merged PR, spec section or release,
  and label proposals as proposals (CONVENTIONS §6).
- Decide per item whether it's Delta, Iceberg, or both, and say so rather than
  writing "open table formats" where only one has it.

## Open questions

- One post, or a short sub-series (files and vectors; updates; indexes)?
- Primary target: openlakehouse.io with cross-posts to delta.io and
  unitycatalog.io, or split by format?
