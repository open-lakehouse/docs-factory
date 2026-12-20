# Provisioning runbook

The manual, once-only setup behind docs-factory's workflows: the GitHub Apps,
environments, variables and secrets a human creates. Review itself runs in
olai-sigint (lakehouse-data `docs/deployment.md#reviewers`); the Neon review app
this runbook used to provision was removed in #512.

---

## Review: olai-sigint

Three workflows talk to olai-sigint, each signed in through GitHub OIDC (no
stored secret):

- `review-manifest.yml` uploads the review bundle on every push to `main` and
  calls `RegisterManifest`, gated by `vars.REVIEW_REGISTER_SIGINT`.
- `ci.yml`'s `ready-approvals` asks `GetReviewState` for each page a PR moves to
  `ready`, as `vars.DATABRICKS_PR_CLIENT_ID` against `vars.DATABRICKS_HOST` and
  `vars.SIGINT_URL`. It's the `default` ruleset's required check; missing vars
  fail it.
- `release-compat.yml` runs on the `release/**` branches olai-sigint's *Release*
  opens, and commits the regenerated `docsnip compat --fix` output. To
  provision it:
  1. A `release` environment, branch-restricted to `release/**`.
  2. In it, variable `FACTORY_APP_CLIENT_ID` and secret
     `FACTORY_APP_PRIVATE_KEY`: the factory GitHub App olai-sigint releases as,
     which already has **Contents: write** on docs-factory. It keeps a stored
     key: a workload federation policy trusts one exact branch, and every
     release branch is new.

---

## UC docs (unitycatalog.io/docs)

The reader-facing Unity Catalog docs are served by the **uc-website** app
(open-lakehouse/uc-website) at `unitycatalog.io/docs`.
`.github/workflows/uc-docs-sync.yml` checks uc-website out, emits the `ready`
pages straight into the directories the emitter owns there
(`src/content/docs/`, `src/generated/docs/`, `src/vendor/docs-plugins/`,
`public/docs/`), gates on uc-website's tests and build, and keeps one
`docs-factory/sync` PR open. uc-website's own Vercel project builds every PR
from Git and ships `main`. The workflow skips until `UC_DOCS_UPSTREAM_REPO` is
set. To provision it:

1. **GitHub App.** A private, org-owned app with repository permissions
   **Contents: write** and **Pull requests: write**, no webhook, installed on
   uc-website (and on olai-matrix, for `review-manifest.yml`'s dispatch).
2. **docs-factory settings.**
   - Repo variable `UC_DOCS_UPSTREAM_REPO` = `open-lakehouse/uc-website`.
   - A `uc-docs-sync` environment, branch-restricted to `main`, holding the
     variable `UC_DOCS_APP_CLIENT_ID`. No private key: both workflows mint the
     App's token from their OIDC token (workload federation, in public preview).
3. **Workload federation policies** on the App (its settings → *Credentials* →
   *Workload federation*), one per workflow. Each trusts repository
   `open-lakehouse/docs-factory`, branch `refs/heads/main`, events `push` and
   `workflow_dispatch`, and the claim `environment` = `uc-docs-sync`:
   - workflow `.github/workflows/uc-docs-sync.yml`;
   - workflow `.github/workflows/review-manifest.yml`.
4. **First sync.** Run *Sync UC docs upstream* via `workflow_dispatch` and
   confirm the PR opens with only the emitted directories changed.
5. **Origin.** Canonicals, the sitemap, and twins are absolute URLs on
   `https://unitycatalog.io` under `/docs` (`emit/docs/sites/unitycatalog-docs.mjs`,
   override `UC_DOCS_ORIGIN`).
6. **Legacy host.** Point `docs.unitycatalog.io/*` at `unitycatalog.io/docs/*`
   (a domain-level redirect). The emitted `redirects.json` then sends the
   legacy MkDocs paths on to their pages; its source map is
   `emit/docs/sites/unitycatalog-redirects.json`.
7. **Branch protection** on uc-website `main`: require its CI and the Vercel
   check. Merging the sync PR is the release step.

Locally, `just uc-docs` emits with drafts into the uc-website checkout beside
the main docs-factory checkout (or `UC_WEBSITE_DIR`) and runs its dev server.

---

## Reference — the moving parts in code

| Concern | File |
|---|---|
| Review bundle | `emit/targets/review.mjs`, `.github/workflows/review-manifest.yml` |
| Approval check | `tools/review-feedback/src/cli.ts` (`check-ready`), `ci.yml` `ready-approvals` |
| Release compat output | `.github/workflows/release-compat.yml` |
| App tokens from OIDC | `uc-docs-sync.yml`, `review-manifest.yml` (`notify-matrix`) |
| UC docs delivery | `.github/workflows/uc-docs-sync.yml`, `emit/docs/sites/unitycatalog-docs.mjs`, `emit/docs/sites/unitycatalog-redirects.json` |
