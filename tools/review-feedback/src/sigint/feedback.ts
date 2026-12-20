// sigint's review threads as the tool's FeedbackThreads. Each one becomes a
// docs_factory.review.v1 Thread first (a root comment carrying the anchor, then
// the replies), so locate(), matchSuggestion and the formatters stay the single
// implementation.
import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { timestampDate } from "@bufbuild/protobuf/wkt";
import { Code, ConnectError } from "@connectrpc/connect";
import { ConfigError } from "../config.js";
import { type FeedbackThread, type ListOptions, matchesState, toFeedback } from "../feedback.js";
import {
  AnchorState,
  type CommentSchema,
  CommentScope,
  ContentArea,
  type ContentRef,
  ContentRefSchema,
  SuggestionState,
  ThreadSchema,
} from "../gen/docs_factory/review/v1/messages_pb.js";
import type {
  PageRef,
  PageRefSchema,
  Person,
  Thread,
  VersionSummary,
} from "../gen/olai/sigint/v1/review_pb.js";
import { sourcePathForRef } from "../locate.js";
import type { SigintClient } from "./transport.js";

/** The pages sigint has, by `area:project:slug` (its PageRef has no bucket). */
export type PageIndex = Map<string, VersionSummary>;

export const keyOf = (p: { area: string; project?: string; slug: string }) =>
  `${p.area}:${p.project ?? ""}:${p.slug}`;

export async function pageIndex(client: SigintClient): Promise<PageIndex> {
  const { pages } = await client.listContent({});
  return new Map(pages.map((v) => [keyOf(v), v]));
}

/** The tool's ContentRef for a sigint page, which also carries the bucket. */
export function contentRef(
  page: Pick<PageRef, "area" | "project" | "slug"> | undefined,
  index: PageIndex,
): ContentRef {
  const v = page && index.get(keyOf(page));
  return create(ContentRefSchema, {
    area: page?.area === "blogs" ? ContentArea.BLOGS : ContentArea.DOCS,
    project: page?.area === "blogs" ? undefined : page?.project,
    bucket: page?.area === "blogs" ? undefined : v?.bucket,
    slug: page?.slug ?? "",
  });
}

export function pageRef(ref: ContentRef): MessageInitShape<typeof PageRefSchema> {
  return ref.area === ContentArea.BLOGS
    ? { area: "blogs", slug: ref.slug }
    : { area: "docs", project: ref.project ?? "", slug: ref.slug };
}

export const personName = (p: Person | undefined) =>
  !p
    ? "unknown"
    : p.displayName
      ? `${p.displayName} (${p.email || p.userId})`
      : p.email || p.userId;

/** What one GetVersion of a page's latest version tells the locator. */
interface PageDetail {
  /** Section fingerprints by anchor, in the latest version. */
  fingerprints: Map<string, string>;
  /** Each version's commit, by version id. */
  shas: Map<string, string>;
}

async function pageDetail(client: SigintClient, versionId: string): Promise<PageDetail> {
  const v = await client.getVersion({ id: versionId });
  return {
    fingerprints: new Map(v.sections.map((s) => [s.anchor, s.fingerprint])),
    shas: new Map(v.history.map((h) => [h.id, h.gitSha])),
  };
}

/** Runs `fn` over `items`, `limit` at a time. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

const ANCHOR: Record<string, AnchorState> = {
  exact: AnchorState.EXACT,
  moved: AnchorState.MOVED,
  rewritten: AnchorState.REWRITTEN,
  section: AnchorState.SECTION,
};

const SUGGESTION: Record<string, SuggestionState> = {
  open: SuggestionState.OPEN,
  applied: SuggestionState.APPLIED,
  dismissed: SuggestionState.DISMISSED,
};

/**
 * A bundle path as the checkout's: `sources/<repo path>` is a snippet or
 * image as committed, `source.md` the page itself. Anything else (an emitted
 * companion) has no source file to edit.
 */
export function repoPath(bundlePath: string, ref: ContentRef, repoRoot: string | undefined) {
  if (bundlePath.startsWith("sources/")) return bundlePath.slice("sources/".length);
  if (bundlePath === "source.md") {
    if (ref.area === ContentArea.BLOGS) return `blogs/${ref.slug}/index.md`;
    return repoRoot ? sourcePathForRef(repoRoot, ref) : undefined;
  }
  return undefined;
}

/** The docs_factory-shaped thread, then FeedbackThread with sigint's own ids and authors. */
export function toFeedbackThread(
  thread: Thread,
  index: PageIndex,
  detail: PageDetail | undefined,
  repoRoot: string | undefined,
): FeedbackThread | undefined {
  const [first, ...rest] = thread.comments;
  if (!first) return undefined;
  const ref = contentRef(thread.page, index);
  const sel = thread.selector?.kind;
  const quote = sel?.case === "textQuote" ? sel.value : undefined;
  const code = sel?.case === "codeRange" ? sel.value : undefined;
  const codePath = code ? (repoPath(code.path, ref, repoRoot) ?? code.path) : undefined;
  const root: MessageInitShape<typeof CommentSchema> = {
    id: first.id,
    ref,
    anchorSlug: thread.sectionAnchor,
    anchorFingerprint: detail?.fingerprints.get(thread.sectionAnchor) ?? "",
    bodyMd: first.bodyMd,
    viaAgent: first.viaAgent,
    scope: !thread.sectionAnchor && !code ? CommentScope.DOCUMENT : CommentScope.SECTION,
    selector: quote && {
      quote: quote.exact,
      prefix: quote.prefix,
      suffix: quote.suffix,
      start: quote.start,
    },
    codeSelector: code && {
      path: codePath,
      line: code.startLine,
      endLine: code.endLine,
      lineHash: code.lineHash,
    },
    authoredVersionId: thread.authoredVersionId || undefined,
    authoredGitSha: detail?.shas.get(thread.authoredVersionId),
    anchorState: ANCHOR[thread.anchorState] ?? AnchorState.EXACT,
    anchorCurrentQuote: thread.anchorCurrentQuote || undefined,
    suggestion: first.suggestion && {
      original: first.suggestion.original,
      replacement: first.suggestion.replacement,
      state: SUGGESTION[first.suggestion.state] ?? SuggestionState.OPEN,
    },
  };
  const neon = create(ThreadSchema, {
    root,
    replies: rest.map((c) => ({ id: c.id, viaAgent: c.viaAgent, bodyMd: c.bodyMd })),
    resolved: thread.state === "resolved",
  });
  const v = thread.page && index.get(keyOf(thread.page));
  const title = v?.title || thread.page?.slug || "";
  const fb = toFeedback(
    neon,
    { ref, title },
    thread.anchorState === "orphaned",
    repoRoot,
    thread.id,
  );
  if (!fb) return undefined;
  return {
    ...fb,
    comments: thread.comments.map((c) => ({
      id: c.id,
      author: personName(c.author),
      viaAgent: c.viaAgent,
      createdAt: c.createdAt ? timestampDate(c.createdAt).toISOString() : undefined,
      body: c.bodyMd,
    })),
  };
}

/** The threads' pages' details, one GetVersion each, only when locating. */
async function details(
  client: SigintClient,
  threads: Thread[],
  index: PageIndex,
  repoRoot: string | undefined,
): Promise<Map<string, PageDetail>> {
  if (!repoRoot) return new Map();
  const versions = [
    ...new Set(
      threads.flatMap((t) => {
        const v = t.page && index.get(keyOf(t.page));
        return v ? [v.id] : [];
      }),
    ),
  ];
  const got = await mapLimit(
    versions,
    8,
    async (id) => [id, await pageDetail(client, id)] as const,
  );
  return new Map(got);
}

async function feedbackOf(
  client: SigintClient,
  threads: Thread[],
  index: PageIndex,
  repoRoot: string | undefined,
): Promise<FeedbackThread[]> {
  const byVersion = await details(client, threads, index, repoRoot);
  return threads
    .map((t) => {
      const v = t.page && index.get(keyOf(t.page));
      return toFeedbackThread(t, index, v && byVersion.get(v.id), repoRoot);
    })
    .filter((t): t is FeedbackThread => t !== undefined);
}

export async function listFeedback(
  client: SigintClient,
  opts: ListOptions = {},
): Promise<FeedbackThread[]> {
  if (opts.area === "model") {
    throw new ConfigError("olai-sigint has no model threads; its pages are docs and blog posts");
  }
  const filter = opts.state ?? "open";
  const index = await pageIndex(client);
  const page =
    opts.slug && (opts.area === "blogs" || opts.project)
      ? opts.area === "blogs"
        ? { area: "blogs", slug: opts.slug }
        : { area: "docs", project: opts.project, slug: opts.slug }
      : undefined;
  const { threads } = await client.listThreads({
    page,
    state: filter === "all" ? "all" : "open",
    awaitingAgent: filter === "open",
  });
  const wanted = threads.filter((t) => {
    const p = t.page;
    if (!p) return false;
    if (opts.area && p.area !== opts.area) return false;
    if (opts.project && p.project !== opts.project) return false;
    if (opts.slug && p.slug !== opts.slug) return false;
    return true;
  });
  const out = await feedbackOf(client, wanted, index, opts.repoRoot);
  return out.filter((t) => matchesState(t.state, filter));
}

/** One thread by its id, or by any of its comments' ids. */
export async function getThread(
  client: SigintClient,
  id: string,
  opts: { repoRoot?: string } = {},
): Promise<FeedbackThread | undefined> {
  let thread: Thread | undefined;
  try {
    thread = (await client.getThread({ id })).thread;
  } catch (e) {
    const code = ConnectError.from(e).code;
    if (code !== Code.NotFound && code !== Code.InvalidArgument) throw e;
  }
  if (!thread) {
    const { threads } = await client.listThreads({ state: "all" });
    thread = threads.find((t) => t.comments.some((c) => c.id === id));
  }
  if (!thread) return undefined;
  const [fb] = await feedbackOf(client, [thread], await pageIndex(client), opts.repoRoot);
  return fb;
}

// `as_agent` makes a person's reply an agent's, with only an agent's rights; the
// factory App's principal is an agent already, and it changes nothing there.

export async function reply(
  client: SigintClient,
  thread: Pick<FeedbackThread, "id">,
  body: string,
): Promise<{ id?: string }> {
  const res = await client.reply({ threadId: thread.id, bodyMd: body, asAgent: true });
  const comments = res.thread?.comments ?? [];
  return { id: comments[comments.length - 1]?.id };
}

export async function markSuggestionApplied(client: SigintClient, threadId: string): Promise<void> {
  await client.setSuggestionState({ threadId, state: "applied", asAgent: true });
}
