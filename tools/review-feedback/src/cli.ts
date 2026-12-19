#!/usr/bin/env bun
// review-feedback CLI: the same core as the MCP server, for terminals, scripts,
// and agents without MCP. Output is markdown by default, JSON with --json.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { Code, ConnectError } from "@connectrpc/connect";
import { backend, sigintBackend } from "./backend.js";
import { describeError, type ReviewClient, reviewClient } from "./client.js";
import {
  type BackendName,
  ConfigError,
  configPath,
  readStoredConfig,
  resolveBackend,
  resolveConfig,
  resolveSigintConfig,
  type StoredConfig,
  writeStoredConfig,
} from "./config.js";
import type { FeedbackThread, ListOptions, StateFilter } from "./feedback.js";
import { formatRequests, formatStatuses, formatThread, formatThreads } from "./format.js";
import { browserLogin } from "./login.js";
import { repoRoot } from "./repo.js";
import type { RequestFilter, RequestKind } from "./requests.js";
import type { PageStatusFilter } from "./status.js";

const USAGE = `review-feedback: read and answer docs-factory review threads

Usage:
  review-feedback login [--url <site>] [--api-url <api>] [--token <dfr_…|->]
  review-feedback login --backend sigint (--sigint-url <app url> [--profile <p>]
                        | --connection <uc connection> [--profile <p>])
  review-feedback whoami
  review-feedback list [--area docs|blogs|model] [--project p] [--slug s]
                       [--state open|awaiting|unresolved|all] [--excerpt] [--json]
  review-feedback show <thread-id> [--json]
  review-feedback pull [--out .review] [list filters]
  review-feedback reply <thread-id> (--body <md> | --file <path|->) [--applied]
  review-feedback status [--filter awaiting-ready|unapproved-ready|in-review|all]
                         [--area docs|blogs] [--project p] [--slug s] [--json]
  review-feedback requests [--filter accepted|open|all] [--kind page|journey]
                           [--project p] [--json]
  review-feedback complete-request <id> --planned <backlog-id> [--pr <url>]
  review-feedback check-ready [--base origin/main]

Every command takes --backend neon|sigint (default neon: the review app is the
record until the cutover; olai-sigint is the preview).

Config: flags, then DOCS_REVIEW_BACKEND; DOCS_REVIEW_URL / DOCS_REVIEW_API_URL /
DOCS_REVIEW_TOKEN for neon; DOCS_REVIEW_SIGINT_URL / DOCS_REVIEW_SIGINT_CONNECTION /
DATABRICKS_CONFIG_PROFILE / DOCS_REVIEW_SIGINT_TOKEN for sigint; then
${configPath()} (written by login).`;

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    url: { type: "string" },
    "api-url": { type: "string" },
    token: { type: "string" },
    backend: { type: "string" },
    "sigint-url": { type: "string" },
    profile: { type: "string" },
    connection: { type: "string" },
    area: { type: "string" },
    project: { type: "string" },
    slug: { type: "string" },
    state: { type: "string" },
    excerpt: { type: "boolean" },
    json: { type: "boolean" },
    out: { type: "string" },
    body: { type: "string" },
    file: { type: "string" },
    applied: { type: "boolean" },
    filter: { type: "string" },
    kind: { type: "string" },
    planned: { type: "string" },
    pr: { type: "string" },
    base: { type: "string" },
    help: { type: "boolean", short: "h" },
  },
});

const readStdin = () => readFileSync(0, "utf8");

function flagConfig(): StoredConfig {
  return {
    backend: flags.backend as BackendName | undefined,
    url: flags.url,
    apiUrl: flags["api-url"],
    token: flags.token,
    sigintUrl: flags["sigint-url"],
    profile: flags.profile,
    sigintConnection: flags.connection,
  };
}

const connection = () => backend(flagConfig());

function listOpts() {
  const area = flags.area as ListOptions["area"];
  if (area !== undefined && area !== "docs" && area !== "blogs" && area !== "model") {
    throw new ConfigError("--area must be docs, blogs, or model");
  }
  const state = (flags.state ?? "open") as StateFilter;
  if (!["open", "awaiting", "unresolved", "all"].includes(state)) {
    throw new ConfigError("--state must be open, awaiting, unresolved, or all");
  }
  return { area, project: flags.project, slug: flags.slug, state, repoRoot: repoRoot() };
}

const print = (s: string) => process.stdout.write(`${s}\n`);
const json = (v: unknown) =>
  print(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x), 2));

/**
 * Store how to reach olai-sigint and check it: the Databricks CLI holds the
 * credential, so nothing secret is written here.
 */
async function sigintLogin() {
  const stored = readStoredConfig();
  const next: StoredConfig = {
    ...stored,
    backend: "sigint",
    sigintUrl: flags["sigint-url"] ?? stored.sigintUrl,
    profile: flags.profile ?? stored.profile,
    sigintConnection: flags.connection ?? stored.sigintConnection,
  };
  const viewer = await sigintBackend(resolveSigintConfig({}, {}, next)).whoami();
  if (!viewer.canReply) {
    throw new ConfigError(
      `olai-sigint sees ${viewer.label}, who may only read: replying needs docs-reviewers ` +
        "or docs-maintainers (or the factory App's principal); nothing saved",
    );
  }
  writeStoredConfig(next);
  print(`Logged in to olai-sigint as ${viewer.label}. Saved to ${configPath()}.`);
}

async function login() {
  if (resolveBackend(flagConfig()) === "sigint") return sigintLogin();
  const stored = readStoredConfig();
  const next: StoredConfig = {
    ...stored,
    backend: flags.backend ? "neon" : stored.backend,
    url: flags.url ?? stored.url,
    apiUrl: flags["api-url"] ?? stored.apiUrl,
  };
  let token = flags.token === "-" ? readStdin().trim() : flags.token;
  if (!token) {
    if (!next.url) throw new ConfigError("pass --url <review site> the first time");
    token = await browserLogin(next.url, (s) => process.stderr.write(`${s}\n`));
  }
  // Save before verifying: a browser login has already minted the token, and a
  // network/TLS failure on the check below mustn't throw it away.
  writeStoredConfig({ ...next, token });
  let viewer: Awaited<ReturnType<ReviewClient["getViewer"]>>["viewer"];
  try {
    ({ viewer } = await reviewClient(resolveConfig({ ...next, token }, {}, {})).getViewer({}));
  } catch (e) {
    if (ConnectError.from(e).code === Code.Unauthenticated) {
      writeStoredConfig(stored);
      throw new ConfigError("the review API rejected the token");
    }
    throw new ConfigError(
      `token saved to ${configPath()}, but checking it failed: ${describeError(e)}`,
    );
  }
  if (!viewer?.authenticated) {
    writeStoredConfig(stored);
    throw new ConfigError("the review API rejected the token");
  }
  print(`Logged in as @${viewer.login}. Saved to ${configPath()}.`);
}

/** Write one markdown file per page under `out`, for agents that read files. */
function pull(threads: FeedbackThread[], out: string) {
  mkdirSync(out, { recursive: true });
  const byPage = new Map<string, FeedbackThread[]>();
  for (const t of threads) byPage.set(t.page, [...(byPage.get(t.page) ?? []), t]);
  for (const [page, ts] of byPage) {
    const file = join(out, `${page.replaceAll("/", "__")}.md`);
    writeFileSync(file, `${formatThreads(ts, { excerpt: true })}\n`);
  }
  print(`Wrote ${byPage.size} page file(s), ${threads.length} thread(s), to ${out}/`);
}

/**
 * Warn about pages this branch moves to `ready` without an approval. Always
 * exits 0: release is git's, and the check only tells the author what the
 * review app knows. In GitHub Actions it emits warning annotations.
 */
async function checkReadyCommand() {
  const root = repoRoot();
  if (!root) throw new ConfigError("check-ready must run inside the checkout");
  let reviews: ReturnType<typeof backend>;
  try {
    if (resolveBackend(flagConfig()) === "neon") {
      const config = resolveConfig(flagConfig());
      if (!config.token) {
        return print("check-ready: skipped, no access token (set DOCS_REVIEW_TOKEN)");
      }
    }
    reviews = backend(flagConfig());
  } catch (e) {
    if (!(e instanceof ConfigError)) throw e;
    return print(`check-ready: skipped, ${e.message}`);
  }
  const gha = process.env.GITHUB_ACTIONS === "true";
  const warn = (path: string, msg: string) =>
    print(gha ? `::warning file=${path},line=1::${msg}` : `warning: ${path}: ${msg}`);
  let checks: Awaited<ReturnType<typeof reviews.checkReady>>;
  try {
    checks = await reviews.checkReady(root, flags.base ?? "origin/main");
  } catch (e) {
    return print(`check-ready: skipped, ${describeError(e)}`);
  }
  if (checks.length === 0) return print("check-ready: no page moves to ready on this branch");
  for (const c of checks) {
    if (c.approved) print(`ok: ${c.page} approved by ${c.approvers.join(", ") || "a maintainer"}`);
    else warn(c.path, `${c.page} is set to ready without an approval in the review app`);
  }
}

async function main() {
  const [cmd, arg] = positionals;
  if (!cmd || flags.help) return print(USAGE);
  switch (cmd) {
    case "login":
      return login();
    case "whoami": {
      const viewer = await connection().whoami();
      return flags.json ? json(viewer.raw) : print(viewer.label);
    }
    case "list": {
      const threads = await connection().listFeedback(listOpts());
      return flags.json ? json(threads) : print(formatThreads(threads, { excerpt: flags.excerpt }));
    }
    case "show": {
      if (!arg) throw new ConfigError("usage: review-feedback show <thread-id>");
      const t = await connection().getThread(arg, { repoRoot: repoRoot() });
      if (!t) throw new ConfigError(`no thread ${arg} (or no access to it)`);
      return flags.json ? json(t) : print(formatThread(t, { excerpt: true }));
    }
    case "pull": {
      const root = repoRoot();
      const out = flags.out ?? join(root ?? ".", ".review");
      return pull(await connection().listFeedback(listOpts()), out);
    }
    case "reply": {
      if (!arg) throw new ConfigError("usage: review-feedback reply <thread-id> --body <md>");
      const body =
        flags.body ??
        (flags.file === "-" ? readStdin() : flags.file ? readFileSync(flags.file, "utf8") : "");
      if (!body.trim()) throw new ConfigError("reply needs --body or --file");
      const c = connection();
      const t = await c.getThread(arg, { repoRoot: repoRoot() });
      if (!t) throw new ConfigError(`no thread ${arg} (or no access to it)`);
      if (flags.applied && !t.suggestion) {
        throw new ConfigError(`thread ${t.id} has no suggestion to mark applied`);
      }
      const posted = await c.reply(t, body);
      if (flags.applied) await c.markSuggestionApplied(t);
      const marked = flags.applied ? " and marked its suggestion applied" : "";
      return print(`Replied on ${t.page} thread ${t.id} (comment ${posted?.id ?? "?"})${marked}.`);
    }
    case "status": {
      const filter = (flags.filter ?? "awaiting-ready") as PageStatusFilter;
      if (!["awaiting-ready", "unapproved-ready", "in-review", "all"].includes(filter)) {
        throw new ConfigError(
          "--filter must be awaiting-ready, unapproved-ready, in-review, or all",
        );
      }
      const { area, project, slug } = listOpts();
      if (area === "model") throw new ConfigError("the model has no release status");
      const pages = await connection().listStatus({
        area,
        project,
        slug,
        filter,
        repoRoot: repoRoot(),
      });
      return flags.json ? json(pages) : print(formatStatuses(pages));
    }
    case "requests": {
      const filter = (flags.filter ?? "accepted") as RequestFilter;
      if (!["accepted", "open", "all"].includes(filter)) {
        throw new ConfigError("--filter must be accepted, open, or all");
      }
      const kind = flags.kind as RequestKind | undefined;
      if (kind && !["page", "journey"].includes(kind)) {
        throw new ConfigError("--kind must be page or journey");
      }
      const requests = await connection().listRequests({
        filter,
        kind,
        project: flags.project,
      });
      return flags.json ? json(requests) : print(formatRequests(requests));
    }
    case "complete-request": {
      if (!arg || !flags.planned) {
        throw new ConfigError("usage: review-feedback complete-request <id> --planned <id>");
      }
      const r = await connection().completeRequest(arg, flags.planned, flags.pr);
      return print(`Marked request ${arg} done as ${r?.plannedId ?? flags.planned}.`);
    }
    case "check-ready":
      return checkReadyCommand();
    default:
      throw new ConfigError(`unknown command "${cmd}"\n\n${USAGE}`);
  }
}

try {
  await main();
} catch (e) {
  process.stderr.write(
    `review-feedback: ${e instanceof ConfigError ? e.message : describeError(e)}\n`,
  );
  process.exit(1);
}
