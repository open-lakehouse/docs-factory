// The operations the CLI and the MCP server run against olai-sigint's review
// pages.
import {
  ConfigError,
  resolveSigintConfig,
  type SigintConfig,
  type StoredConfig,
} from "./config.js";
import type { FeedbackThread, ListOptions, Page } from "./feedback.js";
import type { FeedbackRequest, RequestFilter, RequestKind } from "./requests.js";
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
  whoami(): Promise<Viewer>;
  listFeedback(opts: ListOptions): Promise<FeedbackThread[]>;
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
  };
}

/** The configured connection. Resolved per call, so a mid-session login takes effect. */
export function backend(flags: StoredConfig = {}): Backend {
  return sigintBackend(resolveSigintConfig(flags));
}
