# ADR-0004: The review bundle is the contract between docs-factory and any review host

| Field | Value |
|---|---|
| Status | Accepted |
| Date | 2026-12-03 |
| Supersedes | — |
| Superseded by | — |

*Update (2026-12, #512):* the move is done. olai-sigint is the only review host,
the Neon app in `site/` and `server/` is gone, and content-core and the remark
plugins this ADR names live in `emit/content-core/` and `emit/remark/`. The
Context below describes the state before the move.

## Context

Review is moving out of the Neon app in `site/` + `server/` and into olai-sigint, a
Databricks App with its own Lakebase
([lakehouse-data `proposals/review.md`](https://github.com/open-lakehouse/lakehouse-data/blob/main/docs/proposals/review.md)).
[ADR-0002](ADR-0002-git-ready-is-release.md) still holds: git `ready` on `main` is the
release, and review iterates on drafts that are already on `main`.

Today the review host *is* the factory: `site/` parses the Markdown, resolves
snippets and renders every construct itself, and `server/` receives each version
through `RegisterVersion`, which `site/scripts/build-version-manifest.mjs` feeds.
A second host can't do that without re-implementing content-core, the remark
plugins and the emitters. Two parsers would then disagree about what a page is.

The new host also lives on the other side of a trust and network boundary. CI
signs in to the workspace with GitHub OIDC as `olai-docs-factory-ci`, through a
federation policy pinned to this repository's `main`, and can write to one Unity
Catalog volume, `bronze.docs_factory`
([`deployment.md` § Review ingest identities](https://github.com/open-lakehouse/lakehouse-data/blob/main/docs/deployment.md#review-ingest-identities)).
The estate reads the same files into bronze with Auto Loader. So the hand-off has to
be files, not an RPC, and it has to make sense to readers that come and go
independently of docs-factory's code.

## Considered Options

- **Hosts parse the Markdown themselves.** No new artifact, but every host needs its
  own content-core, and a construct that renders differently in review than on the
  reader's site defeats review.
- **Keep `RegisterVersion` as the contract.** It already carries sections and Merkle
  hashes, but it is shaped by the Neon server's tables, carries no rendered tree or
  companion files, and needs a network call into each host from CI.
- **Lakehouse Federation over the Neon database.** Dropped in the proposal: review
  state moves into Lakebase, so there is nothing left to federate.
- **A file bundle per git SHA, rendered by docs-factory (chosen).**

## Decision

**docs-factory renders, the host displays.** An emit target, `review`
(`emit/targets/review.mjs`, `just emit review [--out DIR]`), writes one bundle for the
content at a git SHA. A host never parses Markdown, resolves a snippet or runs an
emitter. It reads the bundle.

**What a bundle holds.** For every page under `content/` and every post under
`blogs/`, in every status (`private` and `idea` included; review isn't release):

- the page rendered to a [hast](https://github.com/syntax-tree/hast) tree (JSON)
  through `emit/content-core`, with the custom constructs kept as named elements
  instead of flattened: `journey` / `journey-step`, `compatibility-grid`,
  `likec4-view`, `trestle-diagram`, and `code-block` carrying its snippet reference
  (file, region, resolved line range, source hash). Any other directive is a
  `directive` element with its `name` and attributes;
- on each of those elements, what renders it without the repository, as a JSON
  string (hast property values are primitives): `data` on `compatibility-grid`,
  `engine-coverage` and `engine-support` (the report content-core's coverage
  module counts) and on `trestle-diagram` (the snapshot, the files it lists, and
  the refs its node slots link through), and `view` on `likec4-view` (the
  layouted model cut down to that view). Their links are host-neutral strings
  (`page:<area>/<project>/<bucket>/<slug>#anchor`, `script:<repo path>`,
  `model:<element id>`, or an http(s) URL) that each host maps to its routes.
  `@open-lakehouse/content-view` renders the elements from these properties
  alone, and docs-factory's own site passes it the same props;
- the sections: anchor, fingerprint, heading, level, order, parent and depth path,
  plus the Merkle `node_hash` and `subtree_hash`, and the page's `content_hash` and
  `root_hash`. These are the values `RegisterVersion` sends today, from the same code;
- every resolved snippet with its full source file;
- every companion file a reader's site gets: the `.md` twin, the served scripts, the
  environment archive, the page's `llms.txt` entry and each emitted target's output
  (the docs site page, the delta.io or unitycatalog.io MDX for a post). They are
  produced for every page, whatever its status, so a reviewer sees what readers will
  get;
- the `nav.yml` trees (raw and resolved), each project's `compatibility.json` and
  `architecture/dist/`;
- `manifest.json`.

**`manifest.json` indexes the bundle and is written last.** It carries the schema
version, the git SHA and commit time, and every other file in the bundle with its
SHA-256, size, media type and kind. A file that belongs to a page also carries that
page's area, project, slug, `content_hash` and frontmatter status. The uploader copies
every other file first and `manifest.json` last, so **its presence marks a complete
upload**. A reader that finds a SHA directory without one ignores it. A host checks
every file's hash against the manifest before loading anything.

**A bundle is immutable per git SHA.** The bundle for a SHA lives at
`<volume>/<sha>/`. One SHA is one directory, written once: CI skips a SHA that
already has a `manifest.json`, and a new commit is a new directory. The output is a
pure function of the tree at that SHA: no wall-clock times (the commit time comes
from git), sorted file lists and deterministic archives, so a re-run reproduces the
same hashes.

**The schema is versioned by an integer.** `manifest.json` and each page's
`page.json` carry `schema_version`, and the manifest's JSON Schema is published at
[`emit/schema/review-manifest.v1.schema.json`](../../emit/schema/review-manifest.v1.schema.json).

- Adding an optional field, a file kind or a custom element name doesn't change the
  version. Hosts ignore what they don't know.
- Removing or renaming a field, changing what a field means, or changing how a hash
  is computed bumps the version and publishes a new schema file beside the old one.
- A host states which versions it reads and refuses others, rather than guessing.

**The Merkle hashes are defined by content-core until the Rust port lands.**
`node_hash` and `subtree_hash` come from `buildMerkleTree`
(`emit/content-core/tree.mjs`). Each hash is SHA-256 over NUL-joined parts. A
section's prose leaf is `("prose", anchor, fingerprint, direct body text)`, a code
leaf is `("code", lang, raw body)`, and a snippet leaf is `("snippet", path, region,
file hash)`. A heading's own hash is `("h<level>", heading text)`, and its subtree
hash is its own hash followed by its children's subtree hashes, in document order.
lakehouse-data is building a Rust implementation for the host side. It must produce
the same hashes for the same page, and once it exists a cross-check test over a
shared fixture keeps the two in step. Any deliberate change to the algorithm is a
schema bump, because approvals go stale on `subtree_hash`.

## Consequences

### Positive
- One renderer. The host shows the tree content-core produced, and the companions
  are the files the reader's site ships, so review and release can't diverge.
- Hosts are replaceable. olai-sigint, the estate's bronze pipeline and any future
  host read the same files, with no docs-factory code.
- Retries are free. A SHA is written once and registered idempotently, so a failed
  run can simply run again.

### Negative / Trade-offs
- CI has to build every page and every companion on each push to `main`, which needs
  the full toolchain (uv, bun, the LikeC4 CLI).
- Every bundle carries the environment archives and `architecture/dist/` again, so
  the volume grows with every merge. Retention is the host's to decide.
- The hast element names and the manifest fields are now a public contract. Renaming
  one is a schema bump, not a refactor.
- Until the Rust port exists, the hash definition lives in JS, and the two
  implementations can drift without a shared test.
