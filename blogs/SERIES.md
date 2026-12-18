# Blog series (story arcs)

Some narratives span several posts that build on each other into a larger story.
This file is the one place that shows a whole arc and its order; each post also
records its own membership in its front matter (`series` / `series_order`).

**Estate source.** These arcs are the *blog-arc projection* of the estate-level
storyline in [`STORYLINE.md`](./STORYLINE.md) — that file owns the
consolidated "why" and per-repo positioning for the open-lakehouse (`olai`) estate;
this file decides which posts exist, in what order, and in which register. Defer to
`STORYLINE.md` for the estate framing rather than restating it here.

**Rule:** every post in a series must still **stand on its own** — a reader
landing mid-arc shouldn't be lost — while advancing the arc. Keep each arc's
through-line here so individual briefs don't drift from it. See
[`CONVENTIONS.md`](./CONVENTIONS.md) §7.

**Two pillars, then registers.** Since Q1 2027 the thesis-carrying posts sit in two
pillar arcs, **The Agentic Context Stack** (context) and **Trust for Agents**
(control), with a smaller **Choice and Cost** arc beside them, which replace
Building the Open Lakehouse and The Composable Lakehouse (see
[`STRATEGY-2027Q1.md`](./STRATEGY-2027Q1.md)). Inside a pillar, posts still differ by
register: an essay argues the layer, a how-to shows it working. **Chef Casper's Ghost
Kitchen** is the hands-on thread: Casper's is the example business in both pillars.
**Topic overlap across arcs is expected and fine**: when a post reuses a topic another
arc covers, **cross-link the counterpart** ("we argued the why in X; here we build it")
rather than duplicate it. Sort a post into an arc by what it argues, not by what it's
about.

Entry format:

```markdown
## <Series name>
**Through-line:** one-line thesis of the whole arc.
**Posts (in order):**
1. <Title> — `blogs/<slug>/` — <status> — one-line role in the arc
2. …
```

## The Agentic Context Stack

**Register:** essays that argue a layer, and how-tos that run it on Casper's.
**Through-line:** an agent is only as effective as the context it gets. The lakehouse
already holds most of a business's context: data, metadata, semantics, and the
procedures and tools to act on them. Expose it in layers, govern every layer, and
deliver the slice a task needs. Each post names the layer it serves (1 data, 2
metadata, 3 semantics, 4 procedures and tools).
**Cross-links:** layer 1 ↔ the Open Formats for Agents sub-arc (the deep dives the
opener links out to); governed context ↔ Trust for Agents.

**Posts (in order):**
1. The agentic context stack — `blogs/agentic-context-stack/` — idea — the opener: the
   layer map, why each layer needs governing, and why precision beats volume.
2. One business, one meaning, any agent — `blogs/uc-ontology-agents/` — draft — layer 3:
   the UC ontology on Casper's, served to an Omnigent agent over MCP.
3. Unity Catalog Functions for agents, apps, and engines — `blogs/uc-functions/` —
   draft — layer 4: one governed function as an agent tool.
4. Metadata is the first context — `blogs/metadata-as-context/` — idea — layer 2:
   comments, tags, Iceberg REST Catalog labels and lineage, and the snippet generator
   that turns them into ontology snippets.
5. Your architecture is an ontology — `blogs/architecture-ontology/` — idea — layer 3,
   dogfood: our LikeC4 lakehouse model emitted into the UC ontology.
6. Teach the agent at the front door — `blogs/well-known-agent-skills/` — idea — layer
   4: skills published at `/.well-known`.

**Prequel (optional):** What is a Databrick? — `blogs/what-is-a-databrick/` — idea —
composability is why context sources can keep being added; publish only if the opener
needs the background split out.

## Trust for Agents

**Register:** architecture walkthroughs backed by a runnable stack, plus release posts.
**Through-line:** one identity layer and one policy engine govern three kinds of
decision: on data (UC assets), on actions (an agent's tool calls), and on work (what the
factory runs). A decision is only as good as the identity it acts on, and the supply
chain earns that identity. Layers: 1 workload identity, 2 policy on assets, 3 policy on
decisions, 4 earned identity.
**Cross-links:** governed context ↔ The Agentic Context Stack; the hands-on versions ↔
Chef Casper.

**Posts (in order):**
1. Trust in your Open Lakehouse — `blogs/trust-in-your-open-lakehouse/` — draft — the
   foundation: PEP/PDP/PIP vocabulary, credential vending, trusted compute, and why
   agents push governance to the platform.
2. Unity Catalog 0.8: finer privileges, movable ownership, and an external policy
   engine — `blogs/uc-authorization/` — idea — layer 2, the release post: UC 0.8
   only, vendor-neutral.
3. Who decides? Four places to put the access decision behind Unity Catalog —
   `blogs/catalog-pdp-patterns/` — idea — layer 2, the architecture companion:
   patterns A–D on UC, with our Cedar PDP as the demonstration engine.
4. The Trusted Lakehouse — `blogs/trusted-lakehouse/` — idea — layer 1: SPIRE and mTLS
   on Trestle, attribution versus token acquisition.
5. Fine-grained access control is a cross-service contract — `blogs/cross-repo-abac/` —
   draft — layer 2 deep-dive: policy travels catalog → query service → engine.
6. Whose agent is it anyway? — `blogs/omnigent-agent-scoping/` — draft — who an agent
   acts for, the identity that layer 3 decides on.
7. One PDP, three decisions — `blogs/one-pdp-three-decisions/` — idea — layer 3: the
   same Cedar PDP decides UC access, Omnigent tool calls and factory work.
8. The agentic factory is a distributed system — `blogs/agentic-factory/` — idea — layer
   3 at scale, and later the checked control plane.
9. The Agentic Lakehouse — `blogs/agentic-lakehouse/` — idea — the finale of both
   pillars: one environment, every layer, an agent under policy.

**Candidate entries (in `IDEAS.md`):** credential-less releases and attestation over
artifact facts (layer 4); encryption keys and KEK rotation, and upgrading UC OSS (the
production-shaped thread).

## Choice and Cost

**Register:** how-tos on a tested stack.
**Through-line:** the third and fourth of the four Cs (see
[`STRATEGY-2027Q1.md`](./STRATEGY-2027Q1.md)). Put a gateway between agents and
model providers, and choosing a model becomes configuration: any provider,
the right model per task, budgets, and cost attributed to who acted.
**Cross-links:** budgets and attribution act on Trust for Agents' identities;
precise context (The Agentic Context Stack) is also the cheapest context.

**Posts (in order):**
1. The right model for the task — `blogs/right-model-right-task/` — idea — any
   provider behind MLflow's AI Gateway, Omnigent's smart routing and cost
   budgets, and the factory's cost per run, on Casper's agents.

## The Composable Lakehouse (retired 2026-12-17)

Retired in favour of the two pillars. Its posts were re-homed: `governed` → Trust layer
2, `trusted` → Trust layer 1, `agentic` → the finale of both, `what-is-a-databrick` →
prequel to the context stack, `luminescent-lakehouse` → standalone. Still parked here,
not scheduled: `composable-lakehouse`, `governed-lakehouse` (its decision and
enforcement-point half became `catalog-pdp-patterns`), `observable-lakehouse`
(its lineage-as-context half moves into `metadata-as-context`), `interoperable-lakehouse`,
`portable-lakehouse`, `interactive-lakehouse`.

## Build on Unity Catalog

**Register:** practical integrations with Unity Catalog
**Through-line:** Unity Cagtalog Securables are building blocks which allow building
much richer and user aligned experiences. This series features simple services
and examples that leverage the different UC surfaces to create enhanced experiences.

**Posts (in order):**
1. Build your own query editor (BYO-QE)
2. BYO-QE - volume based Files API
3. BYO-QE - query execution + bytes proxy

## Open Formats for Agents

**Register:** essays and deep dives for engine builders and data engineers, on delta.io
and openlakehouse.io.
**Through-line:** the layer-1 sub-arc of The Agentic Context Stack. For data to be
context, an agent has to read it correctly wherever it runs, and fragmentation breaks
that. Implement the protocol once (the kernel), leave the bytes to the engine
(Parquet), and extend the formats for data beyond rows. Each post keeps its own
audience and links back to `agentic-context-stack` in one closing paragraph; the
opener links forward to all of them. Replaces the Kernel Inside arc.

**Posts (in order):**
1. How a Kernel becomes a (AS)Tree — `blogs/kernel-becomes-tree/` — idea — implement
   the protocol once: the C-shaped API, declarative plans and where they stand, and the
   Unified Kernel (the same Rust core in the JVM) as the proof.
2. Parquet is engine territory, and Delta Kernel knows it —
   `blogs/parquet-is-engine-territory/` — draft — leave the bytes to the engine.
3. Parquet and open table formats for GenAI workloads — `blogs/parquet-for-genai/` —
   idea — data beyond rows: the FILE type, efficient column updates, the vector type,
   Parquet improvements, and the proposed Iceberg secondary indexes.

**Later candidates:** a Unified Kernel hands-on (once it publishes a release
artifact); the bytes proxy and the in-browser wasm engine
(`blogs/wasm-lakehouse-preview/`); the Volumes Files API.

## Chef Casper's Ghost Kitchen

**Register:** hands-on how-to (the *how*).
**Through-line:** grow a real application from a single proto file into a
production-shaped, dual-protocol system — following one fictional company
(Chef Casper's Ghost Kitchen) through its stages, so each post is a concrete
step in one continuous build story.

**Posts (in order):**
1. One proto file, a whole app — the Trestle golden path —
   `blogs/trestle-golden-path/` — brief — the opener: model the driver check-in
   domain in proto, run one command, get server + Connect + clients + web app on
   one port. Establishes the running example the arc builds on.
2. _(open — later steps grow the same app: adding governance, a UI, storage, etc.)_

**Candidate future entries (not yet arc members):** the WASM
(`blogs/wasm-lakehouse-preview/`) and headless-UI
(`blogs/headless-lakehouse-ui/`) briefs each have a how-to spine and are natural
Casper steps once the running example needs an in-browser preview or a UI. They
stay standalone until then. Narrative source for the arc now lives in
`blogs/trestle-golden-path/source/` (moved here from the trestle repo) plus
`reference-architecture/Caspers.md`.
