---
title: The ontology, a context layer for agents
summary: Unity Catalog's ontology stores what business terms mean as curated pages and synced snippets, grouped by domain, and serves them to agents over MCP.
diataxis: explanation
project: unitycatalog
explains: lakehouse.ontology
references:
  - lakehouse.catalog
  - lakehouse.table
  - lakehouse.governance.authorization
  - unityCatalogServer
status: draft
---

An agent answers a business question with whatever context it can find, and
the rule that settles the question usually lives in a wiki or glossary the
agent never opened. Unity Catalog's [ontology](model:lakehouse.ontology),
which Databricks calls Unity Ontology, is a context layer the
[server](model:unityCatalogServer) stores, governs, and serves over MCP. It
holds what a term means, which rule applies, how two things relate, and where
the data behind them lives. That knowledge comes in two layers, curated pages
and synced snippets, and domains group both.

## Pages and snippets

A page is curated knowledge, the modeled layer: an authoritative definition
that a curator reviews before it's published. A snippet is learned knowledge:
a short piece of text that a sync brings in from a wiki, a glossary, or a
folder of Markdown files. The two differ in who writes them and how long they
last.

| | Page | Snippet |
| --- | --- | --- |
| Written by | A person or an agent, as a draft | A sync from a knowledge source |
| States | `DRAFT`, then `PUBLISHED` by a curator | None: a snippet is served once its sync finishes |
| Edited by | Its owner, or a curator of its domain | Nobody: change the source and sync again |
| Lifetime | Until deleted | Until a later sync of its source leaves it out |
| Types | Default, or typed: `CLASS`, `PROPERTY`, `RELATIONSHIP` | One kind |

A page starts as a draft, whoever writes it:

```python file=./snippets/ontology_layers.py start=start:page end=end:page
```

Typed pages give the modeled layer the shape of a formal ontology. A class is
a kind of thing, such as Order, and can map to the
[table](model:lakehouse.table) that holds its rows. A property is a fact about
a class and can map to a column. A relationship links two classes with a
cardinality. An RDF or OWL file imports as typed pages, and the export writes
domains and pages back out as Turtle.

The API has no endpoint that creates a snippet. Knowledge reaches the learned
layer only through a source, and it moves into the modeled layer when someone
promotes a snippet to a draft page and a curator publishes it.

## Domains

A domain is a business area, such as *operations* or *finance*, and every page
belongs to exactly one. A domain is bound to a tag key: an asset that carries a
tag with that key belongs to the domain, whatever the tag's value. A tag on a
schema counts for every table in it, and a table can belong to several domains.

Linking knowledge to a table is optional. A travel policy, or the definition of
churn for a warehouse the catalog doesn't govern, belongs in the ontology too.

## How a sync replaces a source's snippets

A knowledge source is one origin of snippets, such as a team wiki. A sync is a
run against that source: it starts, merges batches of items, each keyed by an
`external_id`, and finishes.

```python file=./snippets/ontology_layers.py start=start:sync end=end:sync
```

Finishing a run replaces everything the source sent before. An item with the
same content as last time is left unchanged, and an item the run didn't send is
removed. So a page deleted from the wiki disappears from the ontology at the
next sync.

The same rule could empty a source by accident, when a connector reads the
wrong folder, so the server checks each run before it finishes. A run that
would remove more than 10 of a source's snippets and more than 75% of them is
refused, and nothing is removed
([`SyncRepository`](https://github.com/unitycatalog/unitycatalog/blob/6443f5a9c6afbedef025c00716ca90c40af55003/server/src/main/java/io/unitycatalog/server/persist/knowledge/SyncRepository.java#L315-L328)).
An admin who has checked the change runs the sync again with `force`. The share
is a server setting, `server.knowledge.fail-safe-share`.

## How search ranks knowledge

Search is by keyword, over both layers at once. A record matches only when it
contains every keyword of the query, so a query of one to three precise words
works better than a question. Each match counts by where it was found: a title
or synonym outranks a description, a tag, or a linked asset's name, which
outranks the body. An exact linked asset name ranks first
([`KeywordRanker`](https://github.com/unitycatalog/unitycatalog/blob/6443f5a9c6afbedef025c00716ca90c40af55003/server/src/main/java/io/unitycatalog/server/service/knowledge/KeywordRanker.java#L50-L84)).

```python file=./snippets/ontology_layers.py start=start:search end=end:search
```

The ranking doesn't favor pages over snippets. Instead, the MCP tool
descriptions ask the agent to prefer a published page when a snippet says
something different, and to cite what it used. Synonyms matter more than they
look: an agent that searches *OTD* finds the *On-time delivery* snippet only
because the snippet lists that synonym.

## What an agent can do over MCP

Agents connect to one MCP endpoint, `/api/2.1/unity-catalog/mcp/ontology`, over
Streamable HTTP, and every tool runs as the calling user.

| Tool | What it does |
| --- | --- |
| `ontology_search` | Finds pages and snippets by keyword |
| `ontology_get_asset_info` | Reads a page's body and links, or a catalog, schema, or table with its columns, tags, and domains |
| `ontology_list_domains` | Lists the domains the caller can see |
| `ontology_create_page` | Saves a draft page for a curator to review |
| `ontology_submit_feedback` | Records which results helped; the server logs it and stores nothing |

No tool changes or publishes a page. An agent can write down a rule it learned
from a user, but that rule reaches other agents only after a curator publishes
it.

## How access is decided

The ontology uses the catalog's own
[authorization](model:lakehouse.governance.authorization), and what a reader
sees depends on the object:

- **Domains** are readable by anyone, except a draft domain, which only
  metastore admins see.
- **Pages** that are published are readable by any signed-in user who can see
  their domain. A draft is visible to its owner, the domain's curators (`MODIFY`
  or `MANAGE` on the domain), and metastore admins.
- **Links on a page** are filtered per reader: a link to a table the reader
  can't read is hidden, and the page stays visible.
- **Snippets** reach a caller through MCP search only when the caller can read
  every table the snippet links. Listing snippets directly, and managing
  sources and syncs, needs a metastore admin.

A table permission never hides a page. It hides only the page's link to that
table, so an agent learns the rule without learning where restricted data
lives.

## Next steps

- [Unity Catalog basics](../003-uc-basics/index.md): the securables and
  privileges the ontology's access rules build on.
- [SQL views and metric views as catalog objects](../007-views-and-metric-views/index.md):
  metric views define a measure once; the ontology explains what it means.
