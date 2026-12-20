// Review threads as agent work items: the shape the CLI and the MCP server
// print, and where each thread sits in the checkout.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { timestampDate } from "@bufbuild/protobuf/wkt";
import { parsePlannedSlug } from "../../../site/src/content-core/identity.mjs";
import {
  AnchorState,
  type Comment,
  CommentScope,
  ContentArea,
  type ContentRef,
  SuggestionState,
  type Thread,
} from "./gen/docs_factory/review/v1/messages_pb.js";
import { type Location, locate, matchSuggestion, type SuggestionMatch } from "./locate.js";
import { locateModel, type ModelTarget, modelTarget } from "./model.js";
import { type PlannedSlot, plannedSlots } from "./planned.js";

/**
 * Where a thread stands from the agent's point of view.
 * - `open`: a reviewer is waiting on a change or answer.
 * - `awaiting-reviewer`: the newest comment came from an agent, so the ball is
 *   in the reviewer's court. Skipping these makes reruns idempotent.
 * - `resolved`: closed by a reviewer.
 */
export type AgentState = "open" | "awaiting-reviewer" | "resolved";

export type StateFilter = "open" | "awaiting" | "unresolved" | "all";

export interface FeedbackComment {
  id: string;
  author: string;
  viaAgent: boolean;
  createdAt?: string;
  body: string;
}

export interface FeedbackSuggestion {
  /** The passage verbatim as the reviewer saw it (rendered prose, or source lines). */
  original: string;
  /** Empty means delete the passage. */
  replacement: string;
  state: "open" | "applied" | "dismissed";
  /** Where `original` sits in the checkout, when it maps literally. */
  match?: SuggestionMatch;
}

const SUGGESTION_STATE: Partial<Record<SuggestionState, FeedbackSuggestion["state"]>> = {
  [SuggestionState.OPEN]: "open",
  [SuggestionState.APPLIED]: "applied",
  [SuggestionState.DISMISSED]: "dismissed",
};

export interface FeedbackThread {
  /** The thread root's comment id; what reply/get take. */
  id: string;
  ref: ContentRef;
  /** e.g. `docs/unitycatalog/how-to/create-tables` or `blogs/my-post`. */
  page: string;
  title: string;
  state: AgentState;
  /** The anchored section no longer exists in the latest registered version. */
  orphaned: boolean;
  anchor: {
    /** `document` threads are about the whole page: heading is empty. */
    scope: "section" | "document";
    heading: string;
    fingerprint: string;
    quote?: string;
    code?: { path: string; region: string; line: number; endLine: number };
    /** Where the review server's re-anchoring placed the thread on the latest version. */
    placement?: {
      state: "moved" | "rewritten" | "section";
      /** The heading the comment was written under, when it has moved since. */
      authoredHeading?: string;
      /** For `rewritten`: the text the quote approximately matches now (normalized). */
      currentQuote?: string;
    };
  };
  /** Commit the thread was written against. */
  authoredGitSha?: string;
  comments: FeedbackComment[];
  location?: Location;
  /** The reviewer's proposed wording for the anchored passage. */
  suggestion?: FeedbackSuggestion;
  /** Set on a thread left on a nav.yml planned slot: instructions for writing the page. */
  planned?: { project: string; id: string };
  /** Set on a thread on the estate model: fix it in architecture/model. */
  model?: ModelTarget;
}

export function pageKey(ref: ContentRef): string {
  if (ref.area === ContentArea.MODEL) return `model/${ref.slug}`;
  return ref.area === ContentArea.BLOGS
    ? `blogs/${ref.slug}`
    : `docs/${ref.project ?? ""}/${ref.bucket ?? ""}/${ref.slug}`;
}

/** The thread's comments, oldest first. Replies arrive flattened in id (UUIDv7, time) order. */
function commentsOf(thread: Thread): Comment[] {
  return thread.root ? [thread.root, ...thread.replies] : [...thread.replies];
}

export function agentState(thread: Thread): AgentState {
  if (thread.resolved) return "resolved";
  const comments = commentsOf(thread);
  return comments[comments.length - 1]?.viaAgent ? "awaiting-reviewer" : "open";
}

export function matchesState(state: AgentState, filter: StateFilter): boolean {
  switch (filter) {
    case "open":
      return state === "open";
    case "awaiting":
      return state === "awaiting-reviewer";
    case "unresolved":
      return state !== "resolved";
    case "all":
      return true;
  }
}

export interface Page {
  ref: ContentRef;
  title: string;
  /** A planned slot has no page file; its threads point at the nav.yml entry. */
  slot?: PlannedSlot;
}

function slotFor(repoRoot: string, ref: ContentRef): PlannedSlot | undefined {
  const planned = parsePlannedSlug(ref.slug);
  if (ref.area !== ContentArea.DOCS || !planned) return undefined;
  return plannedSlots(repoRoot).find((s) => s.project === planned.project && s.id === planned.id);
}

function slotLocation(slot: PlannedSlot): Location {
  return {
    path: slot.path,
    startLine: slot.line,
    endLine: slot.line,
    precision: "section",
    drifted: false,
    note: "planned slot: no page yet; these are instructions for writing it",
  };
}

const PLACEMENT: Partial<Record<AnchorState, "moved" | "rewritten" | "section">> = {
  [AnchorState.MOVED]: "moved",
  [AnchorState.REWRITTEN]: "rewritten",
  [AnchorState.SECTION]: "section",
};

/** The server's re-anchoring outcome, when it isn't simply "where it was written". */
function placementOf(root: Comment): FeedbackThread["anchor"]["placement"] {
  const state = PLACEMENT[root.anchorState];
  if (!state) return undefined;
  const authoredHeading =
    state !== "section" && root.authoredAnchorSlug !== root.anchorSlug
      ? root.authoredHeading || root.authoredAnchorSlug || undefined
      : undefined;
  return { state, authoredHeading, currentQuote: root.anchorCurrentQuote || undefined };
}

/** `id` names the thread when the backend's thread id isn't its root comment's. */
export function toFeedback(
  thread: Thread,
  draft: Page,
  orphaned: boolean,
  repoRoot: string | undefined,
  id?: string,
): FeedbackThread | undefined {
  const root = thread.root;
  if (!root) return undefined;
  const code = root.codeSelector;
  // A remembered page (MCP get/reply) carries no slot; recover it from the checkout.
  const slot = draft.slot ?? (repoRoot ? slotFor(repoRoot, draft.ref) : undefined);
  const model = modelTarget(draft.ref);
  const location = slot
    ? slotLocation(slot)
    : !repoRoot
      ? undefined
      : model
        ? locateModel(repoRoot, model)
        : locate(repoRoot, { ...root, ref: draft.ref });
  return {
    id: id ?? root.id,
    ref: draft.ref,
    page: pageKey(draft.ref),
    title: draft.title,
    state: agentState(thread),
    orphaned,
    anchor: {
      scope: root.scope === CommentScope.DOCUMENT ? "document" : "section",
      heading: root.anchorSlug,
      fingerprint: root.anchorFingerprint,
      quote: root.selector?.quote || undefined,
      placement: placementOf(root),
      code: code?.path
        ? { path: code.path, region: code.region, line: code.line, endLine: code.endLine }
        : undefined,
    },
    authoredGitSha: root.authoredGitSha,
    comments: commentsOf(thread).map((c) => ({
      id: c.id,
      author: c.authorName ? `${c.authorName} (@${c.authorLogin})` : `@${c.authorLogin}`,
      viaAgent: c.viaAgent,
      createdAt: c.createdAt ? timestampDate(c.createdAt).toISOString() : undefined,
      body: c.bodyMd,
    })),
    location,
    suggestion: root.suggestion && {
      original: root.suggestion.original,
      replacement: root.suggestion.replacement,
      state: SUGGESTION_STATE[root.suggestion.state] ?? "open",
      match: suggestionMatch(repoRoot, location, root.suggestion.original, Boolean(code?.path)),
    },
    planned: slot && { project: slot.project, id: slot.id },
    model,
  };
}

function suggestionMatch(
  repoRoot: string | undefined,
  loc: Location | undefined,
  original: string,
  code: boolean,
): SuggestionMatch | undefined {
  if (!repoRoot || !loc) return undefined;
  const abs = join(repoRoot, loc.path);
  if (!existsSync(abs)) return undefined;
  return matchSuggestion(readFileSync(abs, "utf8"), loc, original, code);
}

export interface ListOptions {
  area?: "docs" | "blogs" | "model";
  project?: string;
  slug?: string;
  state?: StateFilter;
  /** Checkout to locate threads in; omit to skip locating. */
  repoRoot?: string;
}
