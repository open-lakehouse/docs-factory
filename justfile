# docs-factory task runner. Run `just` (or `just --list`) to see recipes.
# Recipes mirror the "Common commands" in AGENTS.md.

default:
    @just --list

# --- Preview site (Vite + React + MDX, local only) -------------------------

# Full local stack in one command: Postgres (migrated + seeded), the review API
# (AUTH_MODE=mock) with content versions registered, and the preview at :4321.
# Ctrl-C stops the API too. Without Docker it falls back to `just preview`
# (offline mode: content only, no review features).
dev: _site-deps _server-deps
    #!/usr/bin/env bash
    set -euo pipefail
    [ -f server/.env ] || { cp server/.env.example server/.env; echo "Created server/.env from .env.example"; }
    if ! docker info >/dev/null 2>&1; then
        echo "Docker is not running — starting the site only (offline mode, no review API)."
        exec just preview
    fi
    just db-up db-migrate db-seed
    # Job control puts the API in its own process group, so the EXIT trap can
    # stop bun and its --watch child together. mock is forced: an older
    # server/.env may still say anon, under which the gated site admits nobody.
    set -m
    (cd server && set -a && . ./.env && set +a && AUTH_MODE=mock exec bun run dev) &
    api=$!
    trap 'kill -- -"$api" 2>/dev/null || true' EXIT
    for _ in $(seq 60); do
        curl -sf http://localhost:8787/healthz >/dev/null && break
        kill -0 "$api" 2>/dev/null || { echo "review API exited during startup" >&2; exit 1; }
        sleep 0.5
    done
    curl -sf http://localhost:8787/healthz >/dev/null || { echo "review API not healthy after 30s" >&2; exit 1; }
    API_URL=http://localhost:8787 just register-versions
    cd site && bun run dev

# Start the unified local preview at http://localhost:4321 (installs deps first run).
# Renders both content/ (Diátaxis docs) and blogs/ (narrative drafts). Without a
# running review API (`just dev`) the site opens in offline mode as a local author.
preview: _site-deps
    cd site && bun run dev

# Build the preview into site/dist/.
preview-build: _site-deps
    cd site && bun run build

# Install site deps on first run.
_site-deps:
    #!/usr/bin/env bash
    set -euo pipefail
    if [ ! -d site/node_modules ]; then
        echo "Installing site dependencies…"
        (cd site && bun install)
    fi

# --- Emit a blog draft to a downstream target ------------------------------

# Emit blogs/<slug>/index.md to downstream targets: `unitycatalog`
# (unitycatalog.io) and/or `delta` (delta.io); with none given, every target in
# the draft's `target:` list. Produces blogs/<slug>/dist/<target>/ for each.
# See emit/README.md.
#
# `just emit review [--out DIR]` writes the review bundle for every page at HEAD
# instead (ADR-0004), to emit/dist/review/<sha>/ by default.
emit slug *targets: _emit-deps _site-deps
    cd emit && {{ if slug == "review" { "bun targets/review.mjs " + targets } else { "bun emit.mjs --slug " + slug + if targets == "" { "" } else { " --target " + replace(targets, " ", ",") } } }}

# --- Emit a project's docs into a static target site ------------------------

# emit/docs/sites/<site>.mjs names the project, URL scheme, and target. Flags:
# --drafts (include draft pages, for a local preview), --dry-run, --report
# <file.md|.json>, --out <dir>. Writes only changed files and prints a
# page-level change report. Renders content/<project>/ into the site's target:
# the uc-website checkout for the UC docs (UC_WEBSITE_DIR, default
# ../uc-website), the static shell sites/<site>/ otherwise.
emit-docs site *flags: _emit-deps _site-deps
    cd emit && bun docs/emit-docs.mjs --site {{site}} {{flags}}

# Emit one site's docs (drafts included), then build and preview its static site.
docs-site site: (emit-docs site "--drafts")
    cd sites/{{site}} && bun install && bun run build && bun run preview

# The UC docs (drafts included) at /docs in uc-website's dev server.
uc-docs: (emit-docs "unitycatalog-docs" "--drafts")
    cd "$(just uc-website-dir)" && bun install && bun run dev

# The uc-website checkout the UC docs emit into.
uc-website-dir: _emit-deps
    @cd emit && bun -e 'console.log((await import("./docs/sites/unitycatalog-docs.mjs")).default.outDir())'

# The Delta Lake docs site, previewed on :4323.
delta-docs: (docs-site "delta-docs")

_emit-deps:
    #!/usr/bin/env bash
    set -euo pipefail
    if [ ! -d emit/node_modules ]; then
        echo "Installing emitter dependencies…"
        (cd emit && bun install)
    fi

# --- Review API (proto → Connect RPC; backend on Neon Functions) -----------

# Regenerate TypeScript from proto/ into site/src/gen (client + connect-query
# hooks) and server/src/gen (message/service types). Uses buf remote plugins.
buf-gen:
    cd proto && buf generate
    cd proto/vendor && buf generate

# Re-vendor olai-sigint's review.proto from a lakehouse-data checkout at `ref`
# (default: its main), record the commit in proto/vendor/SOURCE, and regenerate.
sigint-proto ref="origin/main" checkout="../lakehouse-intel":
    #!/usr/bin/env bash
    set -euo pipefail
    sha=$(git -C {{checkout}} rev-parse --verify "{{ref}}^{commit}")
    git -C {{checkout}} show "$sha:app/proto/olai/sigint/v1/review.proto" > proto/vendor/olai/sigint/v1/review.proto
    sed -i.bak "s/^commit: .*/commit: $sha/" proto/vendor/SOURCE && rm proto/vendor/SOURCE.bak
    just buf-gen
    echo "vendored review.proto at $sha"

# Lint + breaking-change check the review protos (CI gate).
buf-check:
    cd proto && buf lint
    cd proto/vendor && buf lint

# Strip internal npm-proxy URLs from every committed bun.lock (host-agnostic;
# empty resolution = default registry). Run before opening a PR; the pre-commit
# hook does this automatically on staged lockfiles, and CI --checks it.
strip-lock-proxy:
    bun scripts/strip-bun-lock-proxy.ts

# Regenerate site/src/generated/content-versions.json (body hashes + section
# anchors) from blogs/ and content/. Heading ids match the rendered DOM exactly.
version-manifest: _site-deps
    cd site && node scripts/build-version-manifest.mjs

# Push the manifest to the review API (RegisterVersion per entry). Run after a
# deploy; needs API_URL, and in CI a GitHub Actions OIDC token (RegisterVersion
# is dev-open locally). Locally, run `just server-dev` first.
# Uses bun to run the script since it imports the generated TypeScript client.
register-versions: version-manifest _server-deps
    cd server && set -a && [ -f .env ] && . ./.env; set +a; bun run scripts/register-versions.mjs

# Start the local Postgres (docker-compose in server/) and wait until healthy.
# Credentials come from server/.env (copy server/.env.example first).
db-up:
    cd server && docker compose up -d --wait

# Stop the local Postgres (keeps the data volume).
db-down:
    cd server && docker compose down

# Purge the local Postgres: drop the container AND its data volume, then bring a
# fresh one up and re-apply migrations from scratch. Use after a schema rewrite.
db-reset: _server-deps
    cd server && docker compose down -v && docker compose up -d --wait
    just db-migrate
    just db-seed

# Apply db/migrations/*.sql. Reads DATABASE_URL or the PG* parts from server/.env.
db-migrate: _server-deps
    cd server && set -a && [ -f .env ] && . ./.env; set +a; node scripts/migrate.mjs

# Apply db/seed/*.sql (LOCAL DEV ONLY): synthetic registered users + allowlist
# grants matching the mock provider's personas, so the pickers have content.
# Idempotent (on conflict do nothing). Runs as part of db-reset.
db-seed: _server-deps
    cd server && set -a && [ -f .env ] && . ./.env; set +a; node scripts/seed.mjs

# Resolve null user_identity.github_login rows from their GitHub account id.
# Point DATABASE_URL at the target DB (prod included); pass --dry-run to preview.
# GITHUB_TOKEN (optional, no scopes) lifts GitHub's 60/h unauthenticated limit.
db-backfill-github *args: _server-deps
    cd server && set -a && [ -f .env ] && . ./.env; set +a; node scripts/backfill-github-logins.mjs {{args}}

# Run the review backend locally (same Hono+Connect app the Neon Function runs).
# Defaults AUTH_MODE=mock (x-dev-persona impersonation; under anon the login-gated
# site admits nobody). Reads server/.env if present. See server/README.md.
server-dev: _server-deps
    cd server && set -a && [ -f .env ] && . ./.env; set +a; AUTH_MODE="${AUTH_MODE:-mock}" bun run dev

_server-deps:
    #!/usr/bin/env bash
    set -euo pipefail
    if [ ! -d server/node_modules ]; then
        echo "Installing server dependencies…"
        (cd server && bun install)
    fi

# --- Agent access to review feedback (tools/review-feedback) ---------------

# Agents use the same core through the review-feedback MCP server (.mcp.json);
# see docs/design/agent-feedback.md. First run: `just feedback login --url <site>`.
# Read and answer review threads from the terminal (`just feedback list`).
feedback *args: _feedback-deps
    bun --use-system-ca run tools/review-feedback/src/cli.ts {{args}}

# The CLI/MCP import content-core from site/, so they need site deps too.
_feedback-deps: _site-deps
    #!/usr/bin/env bash
    set -euo pipefail
    if [ ! -d tools/review-feedback/node_modules ]; then
        echo "Installing review-feedback dependencies…"
        (cd tools/review-feedback && bun install)
    fi

# --- Content & tooling ------------------------------------------------------

# Install every uv workspace package.
sync:
    uv sync --all-packages

# Run the default test lane: docsnip tests + service-free tutorial scripts.
# Service-backed tutorial tests are excluded by the pytest addopts marker
# filter, so this stays green with no Docker.
test:
    uv run pytest

# Run the service-backed tutorial tests (opt-in). Needs Docker; each tutorial
# script's [tool.docs-factory] metadata names the compose the harness starts.
# Fails hard (never skips) if Docker/the server is unavailable.
test-services:
    DOCS_FACTORY_LANE=services uv run pytest content

# A service-backed script waits while another checkout's run holds the docs
# environment, and fails if one was left up by hand (`just env-down`). A Rust
# example needs `cargo build --locked --package docs-factory-snippets --examples`.
# Run the named scripts, or every script under a page folder, whatever their lane.
test-snippet +paths:
    DOCS_FACTORY_SELECT="$(python3 -c 'import json, sys; print(json.dumps(sys.argv[1:]))' {{ paths }})" \
        uv run pytest content

# Run the Spark tests (opt-in): scripts with `lane = "spark"`. Needs Java 17 and
# Maven; behind a proxy, set DOCS_FACTORY_MAVEN_MIRROR to a Maven mirror URL.
test-spark:
    DOCS_FACTORY_LANE=spark uv run pytest content

# Run the Scala and Java scripts (opt-in): needs Java 17, scala-cli, and jbang.
# Behind a proxy, DOCS_FACTORY_MAVEN_MIRROR reaches them too. Those that call a
# server run with test-services.
test-jvm:
    DOCS_FACTORY_LANE=jvm uv run pytest content

# Run the Rust scripts (opt-in): builds the snippets crate (content/_rust), whose
# examples they are, then runs each. Those that call a server run with
# test-services.
test-rust:
    cargo build --locked --package docs-factory-snippets --examples
    DOCS_FACTORY_LANE=rust uv run pytest content

# Re-render compatibility tables (e.g. R10's) from script claims.
compat:
    uv run docsnip compat --fix

# Move the UC docs to a new release: rewrite release.yml and every pin matching it,
# then re-render the generated environments, whose recipes carry the image tag.
# Then run the release review (docs/design/docs-versioning.md, skill release-bump).
bump-uc VERSION:
    uv run docsnip bump-uc {{VERSION}}
    just env-render
    just api-specs

# Vendor the OpenAPI specs the docs sites pin into emit/docs/specs/ (the API
# pages' operation lists and .md twins), dropping copies no site pins.
api-specs: _emit-deps
    cd emit && bun docs/api-specs.mjs

# Move the Delta docs to a new Delta Spark release: rewrite content/delta/release.yml
# and every pin matching it. deltalake and DuckDB pins: edit release.yml, then
# `uv run docsnip versions --fix`. Then run the release review, as for bump-uc.
bump-delta VERSION:
    uv run docsnip bump-delta {{VERSION}}

# Validate frontmatter, snippets, and nav.yml manifests (CI gate).
check: _site-deps _emit-deps
    uv run docsnip check
    cd site && node scripts/check-nav.mjs
    cd emit && bun docs/api-specs.mjs --check

# Needs lychee (`brew install lychee`). Emits both sites with drafts first, as CI does.
# Check every external link the docs sites publish (rules in lychee.toml).
check-links: (emit-docs "unitycatalog-docs" "--drafts") (emit-docs "delta-docs" "--drafts")
    lychee --config lychee.toml --no-progress 'sites/*/public/**/*.md' "$(just uc-website-dir)/public/docs/**/*.md" 'architecture/model/**/*.likec4'

# Lint + type-check the Python workspace.
lint:
    uv run ruff check .
    uv run ruff format --check .
    uv run ty check

# --- JS/TS tooling (Biome lint+format, tsc typecheck) -----------------------

# Lint + format-check every JS/TS project with Biome (each project's biome.json
# extends the root // config). Read-only; mirrors what CI's `biome ci` gates.
lint-js: _site-deps _server-deps _emit-deps _feedback-deps
    cd site && bunx biome check
    cd server && bunx biome check
    cd emit && bunx biome check
    cd tools/review-feedback && bunx biome check

# Apply Biome's safe fixes (formatting + safe lint autofixes) across all JS/TS.
format-js: _site-deps _server-deps _emit-deps _feedback-deps
    cd site && bunx biome check --write
    cd server && bunx biome check --write
    cd emit && bunx biome check --write
    cd tools/review-feedback && bunx biome check --write

# CI-form gate: lint + format-check, non-zero exit on any error (never writes).
format-check: _site-deps _server-deps _emit-deps _feedback-deps
    cd site && bunx biome ci
    cd server && bunx biome ci
    cd emit && bunx biome ci
    cd tools/review-feedback && bunx biome ci

# Typecheck the TypeScript projects (site, server, review-feedback) with tsc --noEmit.
typecheck-js: _site-deps _server-deps _feedback-deps
    cd site && bun run typecheck
    cd server && bun run typecheck
    cd tools/review-feedback && bun run typecheck

# Everything CI gates for JS/TS: Biome (lint+format) + tsc typecheck.
check-js: format-check typecheck-js

# Compile the Rust seed helper.
rust:
    cargo build

# --- Architecture model (LikeC4, canonical source of architectural fact) ----

# Interactive dev server for the architecture model (http://localhost:5173).
arch-dev: _arch-deps
    cd architecture && bun run dev

# Interactive dev server for the codebase C4 model (ADR-0010).
codebase-dev: _arch-deps
    cd architecture && bun run codebase:dev

# Validate both LikeC4 models (syntax + semantics). CI-gateable.
arch-check: _arch-deps
    cd architecture && bun run check

# Build the self-contained interactive static site into architecture/dist/static.
arch-build: _arch-deps
    cd architecture && bun run build

# Export the model to architecture/dist/model.json (agent / interactive-site input)
# and the codebase model to dist/codebase.json (checking its bridge ids), then
# refresh the Trestle context artifact that quotes the model.
arch-model: _arch-deps
    cd architecture && bun run model && bun run codebase:model
    uv run docsnip trestle --fix >/dev/null

# Validate + export JSON + build static site in one step. Run after any model edit.
arch-refresh: arch-check arch-model arch-build

# --- Trestle (environment generator, pinned in envs/trestle.toml) -----------

# Install the pinned Trestle CLI into .tools/trestle; a no-op when it's current.
# A repo-local root keeps a global `trestle` at another revision out of the way.
trestle-install:
    #!/usr/bin/env bash
    set -euo pipefail
    read -r git rev package < <(uv run docsnip trestle --pin)
    root=.tools/trestle
    # `trestle --version` prints `trestle <version> (<revision>)` when built with TRESTLE_REVISION.
    if [ -x "$root/bin/trestle" ] && [[ "$("$root/bin/trestle" --version)" == *"($rev)" ]]; then
        exit 0
    fi
    TRESTLE_REVISION="$rev" cargo install --git "$git" --rev "$rev" --locked --root "$root" "$package"

# Snapshot the pinned Trestle's module catalog into architecture/dist/trestle-catalog.json,
# then refresh the context artifact and check the join.
trestle-catalog: trestle-install
    .tools/trestle/bin/trestle env list-modules --json > architecture/dist/trestle-catalog.json
    uv run docsnip trestle --fix

# Every environment shares host ports, so this refuses while another one is up,
# from any checkout. Stop it with `just env-down` before running scripts.
# Start a generated environment (envs/<name>) to work against by hand.
env-up name:
    uv run docsnip stack up {{ name }}

# Stop the docs environment that is up, from whichever checkout started it.
env-down:
    uv run docsnip stack down

# Which docs environment is up, and whether a script run holds it.
env-status:
    uv run docsnip stack status

# Re-render a generated environment (envs/<name>/env.toml), or all of them, with
# the pinned Trestle, then refresh the model fragments, registry facts, and diagram
# snapshot.
env-render name='': trestle-install
    #!/usr/bin/env bash
    set -euo pipefail
    if [ -n "{{ name }}" ]; then dirs=("envs/{{ name }}"); else dirs=(envs/*/env.toml); dirs=("${dirs[@]%/env.toml}"); fi
    scripts/env-render.sh "${dirs[@]}"
    uv run docsnip envs --fix

# Install the LikeC4 tooling on first run.
_arch-deps:
    #!/usr/bin/env bash
    set -euo pipefail
    if [ ! -d architecture/node_modules ]; then
        echo "Installing architecture (LikeC4) dependencies…"
        (cd architecture && bun install)
    fi
