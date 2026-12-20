# docs-factory — internal design & decisions

Design records and decisions about **the docs factory itself** — the tooling that
authors, validates, renders, and ships this repo's content: the emitters and the
review bundle (`emit/`), the `docsnip` content pipeline and the review-feedback
agent tool (`tools/`), and the authoring conventions that tie them together.
Review itself runs in olai-sigint (lakehouse-data).

This is deliberately **separate from [`architecture/`](../architecture/)**, which
holds structural fact about the *open-lakehouse* — the systems we document (catalog,
query engine, table formats, governance, the sibling repos). The dividing line is
the estate's own rule (see `architecture/adr/ADR-0002`): *a fact about how the
lakehouse is built lives in `architecture/`; a decision about how this factory works
lives here.* Neither tree should reach into the other's scope.

The three documentation scopes in this repo:

| Scope | Home | What it is |
|---|---|---|
| **Fact** (the lakehouse) | [`architecture/`](../architecture/) | LikeC4 model, design docs, estate ADRs, glossary |
| **Factory** (the tooling) | **`docs/`** (here) | emitters / review bundle / authoring decisions |
| **Narrative** (the story) | [`blogs/`](../blogs/) | `STORYLINE.md`, `CONVENTIONS.md`, the drafts |

## Layout

```
docs/
  decisions/    factory-scoped ADRs (own sequence; see decisions/README.md)
  design/       factory-scoped design & feasibility docs
    authorization-model.md           Cedar PDP for the review server (retired with the Neon app)
    docs-quality.md                  the rubric docs pages are written and reviewed against
    docs-site-emission.md            emitting a project's docs into a static site (sites/)
    docs-versioning.md               latest-only docs: one release manifest, pin lint, bump, release review
    information-system.md            how the site consumes the estate model
    interactive-docs-site.md         islands / roadmap / auth platform study (retired with the Neon app)
    journey-graph.md                 one estate-wide journey catalog, spec obligations, coverage from the graph (proposal)
    lakehouse-mcp.md                 MCP server over the model, journeys, and Trestle's planner (proposal)
    multi-domain-single-deployment.md one deployment, three doc domains (retired with the Neon app)
    prompt-tracking.md               assistant prompts we track, each mapped to the page it should cite
    release-bump-agent.md            the Omnigent agent a bump could become (not built)
    site-consolidation.md            one React site for unitycatalog.io: marketing, blog, docs (proposal)
    trestle-integration.md           generated environments ↔ estate model ↔ journeys, as built
  deploy/       operational runbooks
    runbook.md                       provisioning: GitHub Apps, environments, variables
```

Repo-wide conventions and commands live in [`../AGENTS.md`](../AGENTS.md); this tree
is the *why* behind them.
