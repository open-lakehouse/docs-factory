# Agent access to review feedback

> **Status:** shipped for local agents and factory sessions, against
> olai-sigint's review pages, which replaced the Neon review app (#512). Hosted
> runs are designed below but not built.

## Context

Most authoring happens through agents, but reviewer feedback lives in the review
database: olai-sigint's `review` schema (lakehouse-data `docs/design.md#review`).
This gives an agent in a git checkout three abilities. It can fetch open review
threads, see exactly which file and lines each one is about, and reply once it
has acted. Resolution stays with the reviewer.

## Shape

```
agent (Claude Code / Omnigent claude-native / Codex)
  │  stdio MCP: list_feedback · get_thread · reply_to_thread (+ suggestion_applied)
  ▼
tools/review-feedback  (runs from the checkout; same core as the CLI)
  │  Connect JSON over fetch, through the Apps proxy or a UC connection
  ▼
olai-sigint ReviewService  ── reads/writes ──▶  review schema (Lakebase)
```

The MCP server runs **next to the checkout**, not as a hosted service. Locating a
thread means reading the working tree, and a hosted server would have to hand raw
anchors back for the agent to resolve itself. The CLI (`just feedback …`) exposes
the same core for scripts and for agents without MCP. `pull` writes per-page
markdown into `.review/` for agents that only read files.

## Identity

The Apps proxy names the caller; the tool stores no secret of its own:

| Who | How | sigint sees |
| --- | --- | --- |
| A person running the tool | `databricks auth token --profile <p>` (U2M, the CLI refreshes it; nothing is stored here) | the person; every write sends `as_agent`, so a reviewer replies with an agent's rights only |
| A factory session | the UC HTTP connection `sigint_review_<target>` through the workspace's external-function API, with the sandbox's `DEFAULT` profile | the factory App's service principal, an agent |
| CI (`check-ready`) | `DOCS_REVIEW_SIGINT_TOKEN`, a federated token minted from GitHub OIDC | the docs-factory PR principal, a reader |

The Apps proxy refuses a sandbox's own credential, which is why the factory
goes through the connection. Its OAuth secret stays in Unity Catalog. A CLI
login carries `all-apis`, which covers sigint's user-authorization scopes, and
the proxy forwards it, so sigint reads the person's groups. Set it up with
`just feedback login --sigint-url <app url> --profile <p>` (or `--connection
<uc connection>`), which fails unless sigint lets the caller reply
(docs-reviewers, docs-maintainers, or the factory App).

Config lives in `~/.config/docs-factory/review-feedback.json` (0600), with
`DOCS_REVIEW_SIGINT_URL` / `DOCS_REVIEW_SIGINT_CONNECTION` /
`DATABRICKS_CONFIG_PROFILE` as overrides. The file is the primary path because
GUI-launched harnesses don't inherit shell env. The MCP server re-reads config
on every call, so a login mid-session takes effect without a restart.

Comments an agent writes are `via_agent`, and the review pages show a "via
agent" badge.

## Agent state

Each thread is presented with a derived state:

| State | Meaning |
|---|---|
| `open` | No agent reply yet, or a human replied after the agent. |
| `awaiting-reviewer` | The newest comment is `via_agent`. |
| `resolved` | Closed by a reviewer. |

`list_feedback` defaults to `open`, which makes reruns idempotent: a thread the
agent answered drops out until a human responds.

## Locating a thread

`locate.ts` uses content-core (`site/src/content-core`) for identity, heading
slugs, normalization, and line hashes. These are the same functions the review
bundle is built with, so ids and hashes agree by construction.

1. Ref to file: blogs map to `blogs/<slug>/index.md`. Docs walk
   `content/<project>/<bucket>/` and match `docIdentity`, which handles `NNN-`
   prefixes, folder mode, and `slug:` overrides.
2. Prose:
   - Find the heading by `anchor_slug`, falling back to the fingerprint (heading
     renamed). Its section runs to the next heading of the same or higher level.
   - Find the quote in that section by normalized, markdown-stripped,
     line-joined text, so it matches across soft breaks and through
     emphasis/links. Fall back to the first 60 characters, with a note that
     the end is a guess. A repeated quote takes the occurrence its stored
     `prefix`, then `suffix`, frames, as the site's `locateSelector` does.
   - Not in the section, or the heading is gone: search the whole page. A hit
     elsewhere is precision `moved`.
   - Still not found: resolve the comment in `git show <authored_git_sha>:<path>`,
     where it matched when written, and follow those lines to the working tree.
     Lines edited in place map through the `git diff -U0` hunks; lines the diff
     shows deleted are looked for verbatim elsewhere (a moved paragraph keeps
     most of its soft-wrapped lines). Either way the result is `moved` with a
     note naming the old lines. No fuzzy text matching: the note can always say
     why these lines were chosen. Skipped when the sha isn't fetched locally.
   - Precision is `quote`, then `moved`, then `section`, then `file`.
3. Page-level (`document` scope) threads are about the whole page and map to the
   file with precision `file`.
4. Code: `code_path` plus `line_hash`. Stay on the original line if its hash
   still matches, otherwise take the nearest line with that hash.
5. Drift: `git diff --quiet <authored_git_sha> -- <path>`. When it reports a
   change, the agent is told to read around rather than trust the numbers, and
   is given the commits since (`git log <sha>..HEAD -- <path>`, the newest five).

## Approvals and releasing

An approval in olai-sigint is the signal to set `status: ready`; merging that
to main is the release
([ADR-0002](../decisions/ADR-0002-git-ready-is-release.md)). Agents read the
signal and never write it:

- `review_status` (CLI `status`) lists pages by review state with their file.
  The default `awaiting-ready` filter is the work: approved pages to flip to
  `ready` in a PR, after any open threads are answered. `unapproved-ready` lists
  pages that reached `ready` without an approval. `private` pages have no
  approval and are never flipped.
- `check-ready --base origin/main` fails on pages a branch moves to `ready`
  without an approval, and when it can't ask. CI runs it as the required
  `ready-approvals` check.
- A release PR that olai-sigint opens changes only the `status:` line;
  `release-compat.yml` commits the regenerated compatibility output onto it.

## Content requests

Reviewers request missing content, placed under a nav section trail (`A › B`)
or a blog series. A maintainer accepts or declines it. `list_content_requests`
(CLI `requests`) defaults to `accepted`. For each one the agent adds a
`planned:` slot with a fresh backlog id, the request's title, and `request:
<id>` under that section of `content/<project>/nav.yml` (blogs: an entry in
`blogs/IDEAS.md`), and opens a PR. Marking the request done is a reviewer's step
in olai-sigint, so the agent reports the request id, backlog id and PR link
instead.

Threads on planned slots and on the estate model were features of the Neon app.
olai-sigint's pages are the review bundle's docs and blog posts, so those
threads don't exist there.

## Suggested edits

A thread root with a prose or code selector can carry a `Suggestion`. It is the
passage verbatim as the reviewer saw it (`original`) plus the `replacement`. An
empty replacement proposes a deletion. It rides on the comment rather than
being a separate object. The rationale is the root's `body_md`, which may be
empty, and discussion happens in ordinary replies. Its lifecycle is a status
only, independent of thread resolution:

| State | Set by |
|---|---|
| `open` | creation, or a reviewer reopening it |
| `applied` | a reviewer, an agent, or the server when a new version lands the edit |
| `dismissed` | a reviewer |

- **Original is rendered text, not Markdown.** For prose the reviewer edits what
  they selected on the page. The site offers suggesting only within one block,
  because the DOM joins text across blocks with no separator. `CreateComment`
  rejects an original whose normalized form isn't the selector's quote, or, for
  code, whose first line doesn't hash to `line_hash`.
- **Mapping onto source** is the agent's job. `matchSuggestion` in `locate.ts`
  finds the original literally in the located lines (whitespace-flexible for
  soft-wrapped prose; trimmed lines for dedented code). It reports the source
  text to replace. With no match, the passage has inline markup the agent
  carries over.
- **Closing the loop.** When a new version registers, an open prose suggestion whose
  quote left its section is marked applied when the section reads like the edit
  landed: the replacement next to the quote's prefix or suffix, or, for a
  deletion, the two joined. Misses are left for a reviewer.

## Transport

The calls are plain Connect JSON over `fetch` (`src/sigint/transport.ts`),
typed by olai-sigint's `review.proto`, vendored in `proto/vendor/` and
refreshed with `just sigint-proto`. Responses decode with unknown fields
ignored, so a field sigint adds doesn't break an older tool. Each sigint thread
is turned into a `docs_factory.review.v1` Thread before `locate` sees it, so
locating has one implementation:

- a thread's id is sigint's UUIDv7, not its first comment's, and `show`/`reply`
  also take a comment id;
- sigint's page has no bucket; `ListContent` supplies it, with the title;
- a code range's path is the bundle's `sources/<repo path>`;
- the authored commit and section fingerprints come from one `GetVersion` per
  page with threads, and only when there's a checkout to locate in;
- status asks `GetReviewState` page by page, 8 at a time, because sigint has no
  list of every page's state.

## Wiring

- `.mcp.json` points at `tools/review-feedback/scripts/mcp.sh`. The launcher
  finds bun outside a login shell, installs deps on first run, and logs to stderr
  because stdout is the MCP channel. `.claude/settings.json` pre-enables the
  server, so an Omnigent `claude-native` session (no interactive approval
  prompt) gets it.
- The skill `.claude/skills/review-feedback` runs the loop: fetch, locate, edit
  per AGENTS.md, check, open a PR, then reply with the PR link. It never resolves.

## Deferred: hosted runs

Nothing here blocks moving the same agent into a Databricks-hosted Omnigent
**managed sandbox**:

- **Identity:** the factory App's principal through the UC connection, as a
  factory session uses today. Its replies are attributed to the agent.
- **Agent config:** an Omnigent agent declaring the same stdio MCP and skill.
  Guardrail policies would block pushes to `main` and any review tool beyond
  list/get/reply, as defense in depth behind sigint's agent role.
- **Triggering:** an Omnigent scheduled task (`execution_target:
  managed_sandbox`, at most hourly) that opens at most one `feedback/*` PR per
  run. `awaiting-reviewer` plus a check for an open PR keeps it idempotent.
  Later, olai-sigint could start a session on new comments instead.
- **Checkout-less agents:** the same core over streamable HTTP, inside the
  Phase 4 docs MCP ([agentic-docs.md](agentic-docs.md)) or a Databricks App,
  returning raw anchors without `locate`.
