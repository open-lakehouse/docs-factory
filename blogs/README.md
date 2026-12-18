# Blogs

Authored, opinionated long-form posts and the research behind them — DevRel
writeups, deep dives into the open-lakehouse stack, and shorter pieces. This is
the landing space for blog ideas and drafts that otherwise scatter across the
sibling code repositories.

One folder per post; cross-cutting concerns live here at the `blogs/` root.

## Layout

```
blogs/
  README.md          # this file — cross-cutting concerns + post index
  CONVENTIONS.md     # how we write blogs — the process (voice, lifecycle, review)
  QUALITY.md         # the review rubric — the criteria (facets a–f, what "good" is)
  IDEAS.md           # ideas backlog — raw ideas parked before they earn a brief
  SERIES.md          # story arcs — multi-post narratives and their order
  tags.yml           # known-tag registry — the authoritative tag vocabulary
  <slug>/
    brief.md         # research/planning before prose (front matter + brief)
    index.md         # the post itself, Markdown (source of truth)
    assets/          # OPTIONAL, on demand — images/diagrams
    snippets/        # OPTIONAL, on demand — extracted, verified code samples
```

## Posts

| Title | Folder | Series | Tags | Status | Target |
|---|---|---|---|---|---|
| Trust in your Open Lakehouse | [`trust-in-your-open-lakehouse/`](./trust-in-your-open-lakehouse/) | Trust for Agents (1) | governance, lakehouse, agents | draft | openlakehouse |
| Unity Catalog storage | [`unity-catalog-storage/`](./unity-catalog-storage/) | — | unity-catalog, governance, lakehouse | draft | unitycatalog |
| The UC Delta API | [`unity-catalog-delta-api/`](./unity-catalog-delta-api/) | — | unity-catalog, delta-lake, iceberg, lakehouse | draft | unitycatalog |
| One catalog, both formats, any engine | [`uc-iceberg-rest/`](./uc-iceberg-rest/) | — | unity-catalog, iceberg, apache-spark, table-formats | draft | unitycatalog |
| Unity Catalog 0.8: finer privileges, movable ownership, and an external policy engine | [`uc-authorization/`](./uc-authorization/) | Trust for Agents (2) | unity-catalog, governance | idea | unitycatalog, openlakehouse |
| Who decides? Four places to put the access decision behind Unity Catalog | [`catalog-pdp-patterns/`](./catalog-pdp-patterns/) | Trust for Agents (3) | unity-catalog, governance | idea | unitycatalog, openlakehouse |
| Open Sharing: share what Unity Catalog governs | [`uc-open-sharing/`](./uc-open-sharing/) | — | unity-catalog, data-sharing, governance, delta-lake | idea | — |
| Unity Catalog Functions for agents, apps, and engines | [`uc-functions/`](./uc-functions/) | The Agentic Context Stack (3) | unity-catalog, lakehouse, agents | draft | unitycatalog |
| One business, one meaning, any agent | [`uc-ontology-agents/`](./uc-ontology-agents/) | The Agentic Context Stack (2) | unity-catalog, agents, ontology | draft | unitycatalog, openlakehouse |
| Trust but Verify: Building the New Unity Catalog Documentation | [`true-unity-catalog-docs/`](./true-unity-catalog-docs/) | — | unity-catalog, delta-lake, lakehouse | draft | unitycatalog |
| Whose agent is it anyway? | [`omnigent-agent-scoping/`](./omnigent-agent-scoping/) | Trust for Agents (6) | agents, governance | draft | openlakehouse |
| Parquet is engine territory, and Delta Kernel knows it | [`parquet-is-engine-territory/`](./parquet-is-engine-territory/) | Open Formats for Agents (2) | file-formats, delta-kernel, datafusion, delta-lake, rust | draft | delta |
| How a Kernel becomes a (AS)Tree | [`kernel-becomes-tree/`](./kernel-becomes-tree/) | Open Formats for Agents (1) | delta-lake, delta-kernel, table-formats, rust, datafusion | idea | delta |
| Parquet and open table formats for GenAI workloads | [`parquet-for-genai/`](./parquet-for-genai/) | Open Formats for Agents (3) | file-formats, table-formats, iceberg, delta-lake, agents | idea | openlakehouse |
| The agentic context stack | [`agentic-context-stack/`](./agentic-context-stack/) | The Agentic Context Stack (1) | agents, lakehouse, unity-catalog, ontology, governance | idea | openlakehouse, unitycatalog |
| Metadata is the first context | [`metadata-as-context/`](./metadata-as-context/) | The Agentic Context Stack (4) | unity-catalog, iceberg, agents, data-lineage, ontology | idea | unitycatalog |
| Your architecture is an ontology | [`architecture-ontology/`](./architecture-ontology/) | The Agentic Context Stack (5) | ontology, unity-catalog, agents, lakehouse | idea | openlakehouse, unitycatalog |
| One PDP, three decisions | [`one-pdp-three-decisions/`](./one-pdp-three-decisions/) | Trust for Agents (7) | governance, agents, unity-catalog, rust | idea | openlakehouse |

## Workflow

The frontmatter status is **idea → draft → ready** (review happens in the review
app, tracked in the DB review lifecycle — not via frontmatter). Ideas are parked in
[`IDEAS.md`](./IDEAS.md); an idea earns its own `<slug>/` folder — at `status: idea`
early (worth ranking/reviewing before it's briefed), or with a `brief.md` at
`status: draft` — once you can write its one-line thesis and name its audience.
Voice, structure, cross-repo sourcing, the humanizer pass, and the multi-agent
quality-review pass are all written up in [`CONVENTIONS.md`](./CONVENTIONS.md) (the
*process*), with the scored quality criteria in [`QUALITY.md`](./QUALITY.md) (the
*rubric*).

Two skills execute this workflow (in `../.claude/skills/`):

- [`blog-post`](../.claude/skills/blog-post/) — author a post through the
  lifecycle (idea → draft → ready). Run it to start or continue a post.
- [`blog-review`](../.claude/skills/blog-review/) — the multi-agent review pass
  (dispatch → score → consolidate over facets a–f). Run it before marking a post
  `status: ready`.

Both skills read `CONVENTIONS.md` + `QUALITY.md` rather than restating them.

- Ideas backlog: [`IDEAS.md`](./IDEAS.md)
- Story arcs: [`SERIES.md`](./SERIES.md)
- Tag vocabulary: [`tags.yml`](./tags.yml)
- Process & review pass: [`CONVENTIONS.md`](./CONVENTIONS.md)
- Quality rubric: [`QUALITY.md`](./QUALITY.md)

## Relationship to other repos

Blogs routinely draw on code across the sibling repositories (delta-rs,
delta-kernel-rs, iceberg-rust, unitycatalog, arrow-datafusion, …); briefs cite
that code with pinned pointers rather than copying it. Writing that already
lives elsewhere — published posts in `openlakehouse-io` (a live site), draft
narratives in `trestle/examples` — is **tracked as pointers in `IDEAS.md`, not
migrated**. Those repos stay authoritative.
