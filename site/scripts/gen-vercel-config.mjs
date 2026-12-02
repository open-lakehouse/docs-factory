// Emit the Build Output API routing config (.vercel/output/config.json) with the
// environment-specific `/api` proxy target baked in.
//
// Why the Build Output API instead of a top-level vercel.json:
//   - The `/api` rewrite DESTINATION differs per environment (the prod Function
//     vs. a per-PR preview Function whose host is only known after that branch's
//     Function is deployed), so it can't be a committed static value.
//   - Vercel reads a project-level `vercel.json` BEFORE the build runs, so a
//     `vercel.json` generated during the build is ignored for that same
//     deployment. The Build Output API is the supported way to emit
//     build-time-generated routing: Vercel consumes `.vercel/output/config.json`
//     AFTER the build. This lets a single builder (Vercel's git integration on
//     `main`, or `vercel deploy --prebuilt` for previews) both build and route
//     in one pass — no second builder racing the production alias, no host
//     committed to the repo. See docs/deploy/runbook.md.
//
// Keeping /api same-origin (rather than pointing the bundle at an absolute
// Function URL) is deliberate: no cross-origin request, no CORS surface. The
// static JS bundle stays URL-free (review-client resolves to "/api"); only this
// routing layer knows the real host.
//
// `/auth` proxies Neon Auth so its session cookie is first-party. Called on its
// own origin, Neon Auth's cookie is a third-party
// cookie to this site, which Safari, Firefox, Brave, and Chrome incognito block.
// The OAuth verifier still admits the user once, but the next session read
// (reload, new tab, JWT expiry) finds no cookie and the gate signs them out.
//
// Env in:
//   NEON_FUNCTION_HOST  host (no scheme) of the review Function for this env,
//                       e.g. review-abc123.functions.neon.tech. Required; the
//                       script fails loudly rather than emit a placeholder.
//   VITE_NEON_AUTH_URL  full Neon Auth URL incl. its `/<db>/auth` path, the same
//                       value the SPA inlines. Unset → no `/auth` route, matching
//                       the bundle, which then hides sign-in.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(here, "..");
const outPath = resolve(siteRoot, ".vercel/output/config.json");

// Strip any accidental scheme/trailing slash so the `https://` prefix below is
// the single source of the scheme.
const stripHost = (v) => v.replace(/^https?:\/\//, "").replace(/\/+$/, "");

/** The Neon Auth URL without a trailing slash, or undefined when unset/blank. */
export function normalizeAuthUrl(v) {
  const t = v?.trim().replace(/\/+$/, "");
  return t ? t : undefined;
}

/**
 * Build the Build Output API v3 `routes` array (pure, for testing). Order matters:
 *   1. `/api/(.*)` proxies RPCs to the Function, stripping the `/api` prefix (the
 *      Hono app mounts Connect at root), and `/auth/(.*)` proxies Neon Auth (when
 *      `authUrl` is set). Both MUST precede filesystem so POSTs aren't swallowed
 *      by the SPA fallback.
 *   2. `.md` / `.py` / `.sh` / `.sql` header rules: noindex + Content-Type, with
 *      `continue: true` so the filesystem handler still serves the actual file.
 *   3. `handle: filesystem` serves the built static assets (incl. the .md twins
 *      and .py/.sh/.sql scripts the review workspace fetches).
 *   4. A companion-file miss guard: any `.md`/`.py`/`.sh`/`.sql`/`scripts.json` request the
 *      filesystem DIDN'T resolve returns a real 404 — it must NOT reach the SPA
 *      catch-all below. Without this, a miss falls through to `/index.html`, and
 *      because the step-2 header rule already stamped `Content-Type: text/markdown`
 *      with `continue: true`, the edge caches that HTML app-shell body UNDER the
 *      `.md` cache key, labeled as markdown. The review workspace's twin fetch then
 *      gets a 200/304 whose body is `<!doctype html>…<div id="root">` and shows the
 *      "no twin" empty state even after the real twin ships (the poisoned entry is
 *      sticky and revalidates to 304). 404ing the miss keeps a companion URL either
 *      a real file or a real 404 — never a mislabeled SPA shell. Must precede the
 *      catch-all.
 *   5. Catch-all → index.html (client-side routing).
 */
export function buildRoutes({ fnHost, authUrl }) {
  return [
    { src: "/api/(.*)", dest: `https://${fnHost}/$1` },
    ...(authUrl ? [{ src: "/auth/(.*)", dest: `${authUrl}/$1` }] : []),

    {
      src: "/(.*)\\.md",
      headers: { "X-Robots-Tag": "noindex", "Content-Type": "text/markdown; charset=utf-8" },
      continue: true,
    },
    {
      src: "/(.*)\\.py",
      headers: { "X-Robots-Tag": "noindex", "Content-Type": "text/x-python; charset=utf-8" },
      continue: true,
    },
    {
      src: "/(.*)\\.sh",
      headers: { "X-Robots-Tag": "noindex", "Content-Type": "text/x-shellscript; charset=utf-8" },
      continue: true,
    },
    {
      src: "/(.*)\\.sql",
      headers: { "X-Robots-Tag": "noindex", "Content-Type": "application/sql; charset=utf-8" },
      continue: true,
    },

    { handle: "filesystem" },
    { src: "/(.*)\\.(md|py|sh|sql)", status: 404 },
    { src: "/scripts\\.json", status: 404 },
    { src: "/.*", dest: "/index.html" },
  ];
}

function main() {
  const functionHost = process.env.NEON_FUNCTION_HOST;
  if (!functionHost || functionHost.trim() === "") {
    console.error(
      "gen-vercel-config: missing required env: NEON_FUNCTION_HOST.\n" +
        "Set it (per Vercel environment) before building — see docs/deploy/runbook.md.",
    );
    process.exit(1);
  }
  const fnHost = stripHost(functionHost);
  const authUrl = normalizeAuthUrl(process.env.VITE_NEON_AUTH_URL);
  const config = {
    version: 3,
    routes: buildRoutes({ fnHost, authUrl }),
  };

  // Serialize + self-validate (JSON.stringify can't produce invalid JSON, but keep
  // the round-trip so a future non-serializable value fails here, not in Vercel).
  const rendered = JSON.stringify(config, null, 2);
  JSON.parse(rendered);

  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, rendered);
  const authNote = authUrl ? `, auth→${new URL(authUrl).host}` : ", no /auth route";
  console.log(`gen-vercel-config: wrote .vercel/output/config.json (api→${fnHost}${authNote}).`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
