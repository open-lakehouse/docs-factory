// The operations the CLI and the MCP server run, over either review backend:
// Neon's review app (the record until the cutover) or olai-sigint (the
// preview). Both return the same shapes, so the output doesn't change.
import { reviewClient } from "./client.js";
import {
  type BackendName,
  ConfigError,
  resolveBackend,
  resolveConfig,
  resolveSigintConfig,
  type SigintConfig,
  type StoredConfig,
} from "./config.js";
import type { FeedbackThread, ListOptions, Page } from "./feedback.js";
import * as neon from "./feedback.js";
import type { FeedbackRequest, RequestFilter, RequestKind } from "./requests.js";
import * as neonRequests from "./requests.js";
import * as sigint from "./sigint/feedback.js";
import * as sigintRequests from "./sigint/requests.js";
import * as sigintStatus from "./sigint/status.js";
import {
  cliToken,
  connectionPost,
  directPost,
  type Post,
  type SigintClient,
  sigintClient,
} from "./sigint/transport.js";
import type { PageStatus, PageStatusFilter, ReadyCheck } from "./status.js";
import * as neonStatus from "./status.js";

export interface StatusOptions {
  area?: "docs" | "blogs";
  project?: string;
  slug?: string;
  filter?: PageStatusFilter;
  repoRoot?: string;
}

export interface Viewer {
  /** One line: who the backend says is calling. */
  label: string;
  /** Whether the backend will let this caller reply. */
  canReply: boolean;
  raw: unknown;
}

export interface Backend {
  name: BackendName;
  whoami(): Promise<Viewer>;
  listFeedback(opts: ListOptions): Promise<FeedbackThread[]>;
  /** `page` is a hint from an earlier list; Neon looks threads up by page. */
  getThread(
    id: string,
    opts: { repoRoot?: string; page?: Page },
  ): Promise<FeedbackThread | undefined>;
  reply(thread: FeedbackThread, body: string): Promise<{ id?: string }>;
  markSuggestionApplied(thread: FeedbackThread): Promise<void>;
  listStatus(opts: StatusOptions): Promise<PageStatus[]>;
  checkReady(repoRoot: string, base: string): Promise<ReadyCheck[]>;
  listRequests(opts: {
    filter?: RequestFilter;
    project?: string;
    kind?: RequestKind;
  }): Promise<FeedbackRequest[]>;
  completeRequest(
    id: string,
    plannedId: string,
    prUrl?: string,
  ): Promise<FeedbackRequest | undefined>;
}

export function neonBackend(flags: StoredConfig = {}): Backend {
  const config = resolveConfig(flags);
  if (!config.token) throw new ConfigError("no access token; run `review-feedback login`");
  const client = reviewClient(config);
  return {
    name: "neon",
    async whoami() {
      const { viewer } = await client.getViewer({});
      return {
        label: viewer?.authenticated ? `@${viewer.login}` : "anonymous",
        canReply: Boolean(viewer?.authenticated),
        raw: viewer,
      };
    },
    listFeedback: (opts) => neon.listFeedback(client, opts),
    getThread: (id, opts) => neon.getThread(client, id, opts),
    reply: async (thread, body) => ({ id: (await neon.reply(client, thread, body))?.id }),
    markSuggestionApplied: (thread) => neon.markSuggestionApplied(client, thread.id),
    listStatus: (opts) => neonStatus.listStatus(client, opts),
    checkReady: (root, base) => neonStatus.checkReady(client, root, base),
    listRequests: (opts) => neonRequests.listRequests(client, opts),
    completeRequest: (id, plannedId, prUrl) =>
      neonRequests.completeRequest(client, id, plannedId, prUrl),
  };
}

export function sigintPost(config: SigintConfig): Post {
  if (config.connection) return connectionPost(config.connection, config.profile);
  if (!config.url) throw new ConfigError("no olai-sigint URL configured");
  const token = config.token;
  return directPost(config.url, token ? async () => token : cliToken(config.profile));
}

export function sigintBackend(
  config: SigintConfig,
  client: SigintClient = sigintClient(sigintPost(config)),
): Backend {
  return {
    name: "sigint",
    async whoami() {
      const v = await client.getViewer({});
      const who = v.person?.email || v.person?.userId || "unknown";
      const role = v.role || "reader";
      // A person's tool sends as_agent, so a reviewer or maintainer replies as an agent.
      const asAgent = v.viaAgent ? "" : role === "reader" ? "" : "; replies as an agent";
      return { label: `${who} (${role}${asAgent})`, canReply: role !== "reader", raw: v };
    },
    listFeedback: (opts) => sigint.listFeedback(client, opts),
    getThread: (id, opts) => sigint.getThread(client, id, opts),
    reply: (thread, body) => sigint.reply(client, thread, body),
    markSuggestionApplied: (thread) => sigint.markSuggestionApplied(client, thread.id),
    listStatus: (opts) => sigintStatus.listStatus(client, opts),
    checkReady: (root, base) => sigintStatus.checkReady(client, root, base),
    listRequests: (opts) => sigintRequests.listRequests(client, opts),
    completeRequest: async (id, plannedId, prUrl) =>
      sigintRequests.completeRequest(id, plannedId, prUrl),
  };
}

/** The configured backend. Resolved per call, so a mid-session login takes effect. */
export function backend(flags: StoredConfig = {}): Backend {
  return resolveBackend(flags) === "sigint"
    ? sigintBackend(resolveSigintConfig(flags))
    : neonBackend(flags);
}
