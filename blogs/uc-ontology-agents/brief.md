---
title: One business, one meaning, any agent
slug: uc-ontology-agents
status: draft
tags: [unity-catalog, agents, ontology]
author: Robert Pack
target: [unitycatalog, openlakehouse]
post_type: how-to
audience: Platform and AI engineers who run agents against Unity Catalog OSS and know MCP, but haven't used the ontology branch.
summary: Unity Catalog's open ontology gives every MCP agent the same business definitions. We run it with Omnigent on one Trestle stack, wiki to curated page.
---

## 1. Hook / thesis

The official post says context should work everywhere. This post proves the
open half of that claim on a laptop. One `docker compose` stack runs the Unity
Catalog server from the ontology branch and an Omnigent agent harness. Point
the agent at the catalog's MCP endpoint, and it stops guessing what "on-time
delivery" means at Casper's Kitchens. It finds out, says where it found out,
and leaves a draft when a user teaches it something new.

## 2. Audience

- Platform and AI engineers who run (or are choosing) Unity Catalog OSS and
  wire agents to it. They know what MCP is and have used an agent harness
  (Claude Code, Codex).
- Assumes: catalogs, schemas and tables; what an MCP tool call is; Docker.
- Doesn't assume: the ontology's data model (pages, snippets, domains), the
  knowledge sync protocol, or Omnigent or Trestle.

## 3. Tone / voice

- First person, hands-on, mildly opinionated. The stance: *context is data,
  so govern it like data, and the open version is enough to start*. Show the
  loop running end to end rather than pitch it.
- Be honest about the rough edges we hit. Name them, briefly, as what a
  preview costs:
  - Search ANDs every keyword, so synonyms carry the weight.
  - The branch build won't start on PostgreSQL, so metadata stays in H2.
  - Omnigent doesn't expand `${VAR}` in an uploaded agent's MCP URL.
- Don't restate the announcement's managed features (Ontology Manager,
  OntoRank, Unity Search, Unity Gateway). Link to it once, and draw the line
  between the open core and the platform in one sentence.

## 4. Key takeaways

- The ontology on the Unity Catalog OSS branch has two layers:
  - **pages**: curated, `DRAFT` until a curator publishes them, typed as
    class, property or relationship;
  - **snippets**: synced from wikis and glossaries, and no client can write
    one directly.
  Domains group both.
- Any MCP agent reaches the ontology at `/api/2.1/unity-catalog/mcp/ontology`.
  Its five tools run as the calling user, and an agent can only *draft*.
- Snippets come in through a sync that replaces a source's earlier output. A
  fail-safe refuses a run that would remove more than 10 snippets and more
  than 75% of the source.
- The same question gets a cited, consistent answer once the definition lives
  in the ontology instead of in each agent's prompt.
- The open path: Omnigent, models on a Databricks workspace (or any provider),
  and one Trestle-generated stack.

## 5. Outline

1. **Intro + TL;DR.** Answer first: what the ontology is, the stack, and what
   the agent does. Link the official post.
2. **Why agents disagree.** The stance, kept short. Two agents, two answers
   to "on-time delivery rate per kitchen". Context in prompts doesn't travel.
3. **What's in the open ontology.** Pages versus snippets (small table), and
   domains as tag keys. Link E15 for depth.
4. **Stand up the stack.** A Trestle diagram of `uc-ontology`, the start
   command, and the two variables for Databricks-served models. *Code: env
   commands.*
5. **Teach the catalog Casper's business** (`::::journey`):
   1. Create the domains and tag the tables. *Code.*
   2. Sync the ops wiki into snippets (`uc-knowledge sync markdown_folder`).
      *Code + captured output.*
   3. Import the Casper's ontology (Kitchen, Order, Driver, Delivery, *cooked
      at*) as published typed pages (`uc-knowledge-import-rdf --publish`).
      *Code.*
6. **Give an Omnigent agent the ontology.** The agent YAML with one `type: mcp`
   tool and a SQL tool, the prompt rules (search first, prefer published
   pages, cite, feedback once), and one session transcript, trimmed. *Code:
   agent YAML.*
7. **Close the loop.** The user teaches a rule the ontology lacks, the agent
   calls `ontology_create_page`, a curator publishes it, and the rerun answers
   consistently. *Code: the publish call.*
8. **Rough edges.** Keyword AND search and synonyms; the preview
   build's H2 metadata; the MCP URL interpolation. What closes each one.
9. **What we learned + CTA.** Link E15 and the how-tos, the branch, and
   feedback.

## 6. Source material

- *Code (cross-repo):*
  - `unitycatalog` · `docs/usage/ontology.md` · `6443f5a` — the upstream concept guide.
  - `unitycatalog` · `server/src/main/java/io/unitycatalog/server/mcp/OntologyTools.java` · `6443f5a` — the five tools and their arguments.
  - `unitycatalog` · `server/src/main/java/io/unitycatalog/server/persist/knowledge/SyncRepository.java#L315-L328` · `6443f5a` — the fail-safe.
  - `unitycatalog` · `server/src/main/java/io/unitycatalog/server/service/knowledge/KeywordRanker.java` · `6443f5a` — AND matching and ranking tiers.
  - `unitycatalog` · `ai/knowledge/` · `6443f5a` — `unitycatalog-knowledge`: `KnowledgeClient`, `uc-knowledge sync`, `uc-knowledge-import-rdf`.
  - `unitycatalog` · `examples/knowledge-demo/` · `6443f5a` — the upstream acme demo. We use different data, but follow the same eval idea.
  - `docs-factory` · `envs/uc-ontology/` · #493 — the stack.
  - `docs-factory` · `content/unitycatalog/explanation/009-ontology/` — E15, with its verifier `snippets/ontology_layers.py`.
  - `omnigent` · `docs/AGENT_YAML_SPEC.md` (MCP tools) · v0.26.0 — `type: mcp` with `url` and `headers`.
  - `trestle` · `crates/stack-topology/templates/modules/omnigent/` · `f3a1aee2` — the Omnigent module and its `databricks` model upstream.
- *Prior art:*
  - The official announcement, [Introducing Unity Ontology](https://www.databricks.com/blog/introducing-unity-ontology-open-governed-context-layer-enterprise-ai). This post is its open, hands-on companion and doesn't re-argue it.
  - `blogs/uc-functions/` — the same register, for functions as agent tools.
  - `blogs/omnigent-agent-scoping/` — Omnigent from the operator's side.
- *External refs:*
  - [MCP Streamable HTTP transport](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports) — the protocol version the endpoint pins.
  - The OWL/SKOS mapping in `uc-knowledge-import-rdf` (branch README).

## 7. Call to action

Run the stack and ask the agent a question your own wiki answers. Then read
E15, and send feedback on the branch through the channel the official post
names.

## 8. Publishing target / format

- Primary is `unitycatalog` (unitycatalog.io blog), with `openlakehouse` as the
  cross-post, whose canonical points at the primary.
- About 1,800–2,200 words. Code comes only from `snippets/` through `file=`
  fences. One Trestle diagram, plus one LikeC4 knowledge-flow view in
  `blog-views.likec4` (sync → snippets → promote → page → MCP → agent).
- The Casper's dataset and wiki are new and ours. No acme content is copied.

## 9. Verification / accuracy notes

- Every snippet runs against `envs/uc-ontology` at the pinned branch SHA. Re-pin
  and rerun when the ontology ships in a release, and re-check tool names, the
  `/knowledge/*` paths and the MCP path; the branch may rename them.
- Agent transcripts are captured from a real session on Databricks-served
  `databricks-claude-opus-5-5`. Trim them, but never edit what the agent said.
  Note the model.
- CI can't run the LLM steps. The non-LLM snippets (sync, import, the MCP calls
  by hand, the publish) are scripts. The agent step is shown as a captured
  transcript.
- Don't publish the internal workspace host, profile names or tokens. The
  reader exports their own `DATABRICKS_HOST` and token, or uses provider keys.
- "Unity Ontology" is the official name. In OSS prose, say "Unity Catalog's
  ontology" and use the official name once, as E15 does.

## 10. Open questions / risks

- **Release timing.** When does the branch merge, and into which version? The
  roadmap PR (#2577) lists it under "1.0+". That decides whether the post
  ships on the preview image or on a release.
- **Feedback channel.** Which one does the official post want for OSS users
  (issues, Slack, a discussion)? We don't file issues ourselves.
- **Second explanation page.** Is a separate E page on agent access (MCP,
  run-as-caller, link filtering) worth having, or does E15 cover it?
- **Tool name.** Is the Omnigent integration a first-class "Omnigent +
  Unity Catalog" story here, or one harness among several (Claude Code
  `.mcp.json` as the second example)?
