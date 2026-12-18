# Content strategy, Q1 2027

_Decided 2026-12-17 in an interactive session. [`SERIES.md`](./SERIES.md) holds
the arcs and post order, [`STORYLINE.md`](./STORYLINE.md) the estate framing.
This file holds the quarter: the themes, the cadence, the calendar, the video
backlog and the build work that content waits on. Revisit it at the end of
January, after the UC 1.0 release._

## Where we started

- **Unity Catalog release posts ship.** unitycatalog.io carries the Delta API,
  metric views, Iceberg in 0.7, Volumes, and (December) the 0.8 storage post.
  Each is a tested walkthrough tied to a release.
- **The architecture arc never shipped.** Nothing from the Composable Lakehouse
  arc (ten idea folders) or Building the Open Lakehouse is published.
  *Trust in your Open Lakehouse* is a long-running draft.
- **Drafts wait on small refreshes:** `true-unity-catalog-docs` (still 0.7),
  `uc-functions`, `trestle-golden-path`, `parquet-is-engine-territory`,
  `omnigent-agent-scoping`. Check `uc-iceberg-rest` against the 0.7 Iceberg post
  already on unitycatalog.io before investing more.
- **The ontology is the time-critical anchor.** The official announcement is
  expected around 2026-12-30. The ontology ships experimental in UC OSS 0.9,
  and 1.0 is planned to stabilize it in late January 2027. The `uc-ontology`
  environment, E15 and the post brief exist.

## The message: context, control, choice, cost

_Added 2026-12-18._ The four Cs are the message we use internally and
externally, and the frame the pillars sit under:

- **Context** is what makes an agent useful. It bridges the gap between a
  model's general intelligence and a business's actual work: its data, its
  definitions, its procedures. It is the lead C, and pillar 1.
- **Control** is what makes context safe to hand over: who an agent acts for,
  what it may read, which tools it may call, what work it may run. Pillar 2.
- **Choice** is the freedom to use any model provider. It lets the
  architecture evolve as new models appear, and lets each task get the model
  that fits it.
- **Cost** is what makes it run at scale: route a simple task to a cheap
  model, give a task or an agent a budget, and attribute every call to the
  user, agent and task behind it.

Context only pays off when the other three hold. The open lakehouse meets all
four through the same planes: Unity Catalog is the governance foundation (with
the ontology now joining the context layer), the external policy engine
extends one policy model across data, tool calls and factory work, and the
model gateway delivers choice and cost. On Databricks that gateway is Unity
Gateway; in the open stack it's MLflow's AI Gateway, which our environments
already run.

Choice and cost are each one thread, carried by the gateway, rather than full
pillars. Control supplies the identity that budgets and attribution act on.

**Naming rule:** a post on unitycatalog.io or delta.io names the open
component (MLflow AI Gateway) and keeps vendor-neutral. A post that targets
Databricks readers can name Unity Gateway as the managed equivalent. Every
post claims only what the pinned gateway does in a tested environment.

## Two pillars

Q1 content hangs on two pillars: context, and control (trust). The choice and
cost thread runs beside them. Release walkthroughs keep the cadence and feed
all of them. Each marquee post states which pillar and layer it serves, and
which of the four Cs it carries.

### Pillar 1: the agentic context stack (context)

**Thesis:** an agent is only as effective as the context it gets. The lakehouse
already holds most of a business's context. Expose it in layers, govern every
layer, and deliver the slice a task needs, no more.

| Layer | What it gives the agent | What we have |
|---|---|---|
| 1. Data | The facts | Delta and Iceberg, catalog-managed tables, kernel clients, iceberg-rust, embeddable engines and SQL endpoints (DuckDB, DataFusion, Flight SQL) |
| 2. Metadata | First-pass understanding | UC names, comments and tags, Iceberg REST Catalog labels, lineage (headwaters) |
| 3. Semantics | Agreed meaning | Metric views, the UC ontology (pages, snippets, domains) |
| 4. Procedures and tools | How to act | UC functions, MCP (the ontology MCP, the UC server's MCP), agent skills, instructions |
| Across all layers | The right slice, safely | Read permissions on context, progressive disclosure, task-shaped CLI verbs, search quality |

- Layer 1 carries the formats story. The opener argues it in a paragraph and
  links out to the **Open Formats for Agents** deep dives: implement the
  protocol once (`kernel-becomes-tree`, with declarative plans and the Unified
  Kernel), leave the bytes to the engine (`parquet-is-engine-territory`), and
  extend the formats for data beyond rows (`parquet-for-genai`: the FILE type,
  column updates, vectors, secondary indexes). The deep dives keep their
  engine-builder audience and link back once.
- Seams worth a post each: the ontology's snippet generator turns table and
  column comments into snippets (layer 2 into 3), and the ontology is itself an
  MCP (layer 3 into 4).

### Pillar 2: trust for agents, from the catalog to the factory (control)

**Thesis:** one identity layer and one policy engine govern three kinds of
decision: on **data** (UC assets), on **actions** (an agent's tool calls in
Omnigent), and on **work** (what the factory runs). A decision is only as good
as the identity it acts on, and the supply chain is what earns that identity.

| Layer | What we show | Build status |
|---|---|---|
| 1. Workload identity | SPIFFE/SPIRE and mTLS between bricks; attribution (user, agent acting for a user, workload) versus plain token acquisition | Trestle, in the next 1–2 weeks |
| 2. Policy on assets | UC 0.8 privileges, the OPA seam to the Cedar PDP (breakwater's OPA route), fine-grained access on DataFusion | Built |
| 3. Policy on decisions | Omnigent tool calls decided by the PDP; factory decisions through its Cedar schema and authorize seam | Factory seam built; Omnigent integration built with the factory |
| 4. Earned identity | Signed releases and checksums feeding workload attestation | Releases built; attestation follows layer 1 |
| Later | A checked control plane (formal verification of the factory) | Waits on the first model |

The production-shaped material (encryption keys and KEK rotation, upgrades,
PDP decision logs) is this pillar at a lower altitude, and supplies the
deep-dive talk.

**Where the pillars meet:** reading an ontology page, installing a skill and
calling a function are each a policy decision about an identity. Governed
context is the bridge, and the context-stack opener says so.

### Choice and cost: the gateway and the agent harness

**Thesis:** an agent shouldn't be welded to one model. Put a gateway between
agents and providers, and let the agent harness pick the model per task under a
policy. Choosing a model then becomes configuration: switch providers as better
models ship, route each task to the cheapest model that handles it, cap what a
session spends, and add up what a whole run of work cost.

| What we show | Through | Build status (checked 2026-12-18, Omnigent 0.26) |
|---|---|---|
| Any provider behind one endpoint | MLflow AI Gateway in `uc-mlflow`; Omnigent's models via MLflow's gateway or a Databricks workspace (`uc-ontology`) | Environments built |
| The right model for the task | Omnigent smart routing ("Auto · smart routing"): a router picks harness and model per task, through the AI Gateway's router or a built-in LLM judge; model intents fast / balanced / powerful | Built |
| Session budgets | Omnigent cost policies (`cost_budget`, per-user daily and period budgets, sub-agent budgets, `max_cost_usd` on scheduled tasks), in USD | Built. At the cap it denies the expensive models, so the session drops to a cheaper one rather than stopping; ASK thresholds before that. No token budgets |
| Cost of a run of work | The agentic factory records each Omnigent session's cost per step and sums it per run | Built |
| Plan budgets | `Plan.budget_usd` holds a plan's dispatch at its cap | Recorded, not yet enforced |
| Attribution to who acted | Usage per user, agent and task | Per user in Omnigent's policies; per workload follows Trust layer 1 |

- A budget is literally a policy here: Omnigent's cost budgets are entries in
  its policy engine, beside its guardrails. So this thread leans on Trust, and
  `one-pdp-three-decisions` can show a spend rule next to an access rule.
- The budget gate is the best demo of choice and cost together: over budget,
  the agent keeps working on a cheaper model.
- Context lowers cost too: an agent that gets the precise slice spends fewer
  tokens and fewer retries than one that's handed everything.

### The example business

**Casper's Kitchens** is the business in both pillars: its data, its ontology,
its agents. **Our own lakehouse ontology** (the LikeC4 model: capabilities,
concerns, specs, implementations and their typed relations) gets one dogfood
post and docs page: emit it into the UC ontology, and an agent answers "what
works with what, and where's the proof?" from the catalog's MCP.

## Cadence

- **3–5 marquee posts a month.** Thesis-carrying posts and release posts, each
  in a pillar. Human-written and reviewed in full.
- **Mechanical feature walkthroughs on top.** Generated largely from ready docs
  pages and their tested scripts: one feature, its runnable regions, the
  journeys it proves, the release it landed in. They're produced by the agentic
  factory as a task kind and reviewed in the review app like any draft. Building
  that pipeline is itself content (pillar 2, factory). Rules:
  - a walkthrough only uses `ready` pages and their snippets, never new claims;
  - it carries a canonical link to the docs page it recycles;
  - it never ships without a person's approval.

## Order

Ordering, not dates: each post ships when it's ready and its dependencies have
landed. Only two anchors are external: the ontology announcement (around
2026-12-30) and the UC 1.0 release (planned for late January 2027).

**The Agentic Context Stack**

1. `uc-ontology-agents`: rides the announcement; preview-labeled, then
   re-pinned to 0.9.
2. `agentic-context-stack`: the opener, and the first post to state the four
   Cs. It argues context and names control, choice and cost as what context
   needs to pay off. Links out to every layer's post, including the ones still
   to come, and to the trust and gateway posts.
3. `uc-functions` and `true-unity-catalog-docs` (refreshed to 0.8): ready now,
   in either order.
4. Layer 1, the Open Formats for Agents sub-arc, in order:
   `kernel-becomes-tree` → `parquet-is-engine-territory` → `parquet-for-genai`.
   The tree post waits on the engineering team's sign-off for its Unified
   Kernel claims.
5. `metadata-as-context`, then `architecture-ontology` (waits on the emitter).
6. `well-known-agent-skills`.

**Trust for Agents**

1. `uc-authorization`: with the UC 1.0 release set. Then `catalog-pdp-patterns`,
   once its patterns B and C are runnable (docs-factory#449).
2. `trusted-lakehouse`: waits on Trestle workload identity and mTLS.
3. `one-pdp-three-decisions`: waits on the Omnigent ↔ PDP integration.
4. `agentic-factory` part 1, then `luminescent-lakehouse` with its video.
5. `agentic-lakehouse`: the finale of both pillars and all four Cs, last.

**Choice and cost**

1. `right-model-right-task`: any provider behind the gateway, smart routing
   and session budgets on Casper's agents, and the factory's cost per run. Ready
   to draft after the opener: all of it is built. Plan budgets join once the
   factory enforces them; per-workload attribution waits on Trestle workload
   identity.

Ops pieces (keys, upgrades, signed releases) and the generated walkthroughs
slot in between, as capacity allows.

## Talk tracks

**Keynote framing: the four Cs on an open lakehouse.** Context makes the agent
useful; control, choice and cost make it safe and affordable. One slide per C,
each pointing at the tested stack that shows it. The talks below are the deep
versions.

1. **The agentic context stack on an open lakehouse.** The layer map, Casper's
   agent going from guessing to citing, the architecture-ontology demo.
2. **Trust for agents: identity and policy from the catalog to the factory.**
   One PDP, three decisions; the denied tool call; the factory gate.
3. **Deep dive: workload identity and mTLS in a composable lakehouse.**
   SPIRE attestation, Envoy SDS, short-lived SVIDs as policy principals, key
   rotation. For security and platform audiences.

Each talk reuses its pillar's tested environment, so the demo is the docs.

## Video backlog

The pipeline is in flux and owned by others. Plan full walkthroughs that can be
cut into shorts. Every one runs from a Trestle environment we already test.

| Walkthrough | Environment | Candidate shorts |
|---|---|---|
| Teach the catalog Casper's business (wiki → snippets, Turtle → pages, agent cites, user teaches, curator publishes) | `uc-ontology` | "Two agents, two answers"; the draft-page loop; search ANDs keywords |
| Your architecture as an ontology | `uc-ontology` + model export | "Ask the catalog what works with DuckDB" |
| UC storage on S3-compatible stores (credential, external location, managed table) | `uc-local`, `uc-aistor`, `uc-vast` | One per store |
| One table, many engines (Spark, DuckDB, PyIceberg, iceberg-rust, deltalake) | `uc-aws` | One per engine |
| A whole lakehouse per Neon branch | Luminescent | Branch, break, discard |
| SPIRE + mTLS: the unattested container is refused | trusted stack (to build) | Rotation without restart |
| One PDP, three decisions | trusted stack + Omnigent | The denied tool call |
| The agentic factory runs a plan | luminescent factory | Plan approval; the gate |
| Docs that test themselves (fence → script → CI → compat table) | `unitycatalog` | A failing claim flips a cell |
| UC 0.8 privileges and ownership transfer | `uc-local` | MANAGE in a minute |
| Same agent, three models, one budget | `uc-mlflow` + Omnigent | Swap the provider, keep the agent; over budget, the agent drops to a cheaper model |

## Build work content waits on

Track these outside this file. Content only states what's built (CONVENTIONS §6).

- **Trestle workload identity:** SPIRE module, Envoy SDS, mTLS. Blocks
  `trusted-lakehouse`, talk 3.
- **Omnigent ↔ PDP integration, with the factory:** blocks
  `one-pdp-three-decisions`, talk 2.
- **Rust UC switch from mangrove to unitycatalog-rs:** a separate
  implementation workstream (luminescent's deployed UC, Trestle's
  `unity-catalog-rs` module, which is mangrove today, and the estate docs).
  Until it lands, content names the Rust UC by role, not by repo.
- **Architecture-ontology emitter:** model → Turtle → `uc-knowledge-import-rdf`.
  Blocks `architecture-ontology`.
- **Walkthrough task kind in the factory:** blocks the generated walkthroughs.
- **UC 0.9 / 1.0 tags:** re-pin `uc-ontology` and the ontology docs.
- **Plan budget enforcement in the factory:** `Plan.budget_usd` is recorded
  but nothing checks it yet (the factory docs disagree; the code is the
  authority). Blocks the plan-budget part of `right-model-right-task`. The model
  has no capability for the gateway or for cost control yet; add them when the
  post is drafted.
- **Unified Kernel claims:** validate adoption statements (Spark, other JVM
  engines) with the engineering team before `kernel-becomes-tree` states them.

## Parked for Q1

`interoperable-lakehouse`, `portable-lakehouse`, `interactive-lakehouse`,
`observable-lakehouse` (its lineage-as-context half moves into
`metadata-as-context`), `lakekeeper-delta-api`, `headless-lakehouse-ui`,
`wasm-lakehouse-preview`. Parked means
not scheduled, not deleted.
