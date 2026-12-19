// Review status and the ready check against sigint's derived review state:
// one GetReviewState per page, since sigint has no list of every page's state.
import { Code, ConnectError } from "@connectrpc/connect";
import { pageKey } from "../feedback.js";
import type { GetReviewStateResponse, VersionSummary } from "../gen/olai/sigint/v1/review_pb.js";
import { sourcePathForRef } from "../locate.js";
import {
  matchesFilter,
  nextStep,
  type PageStatus,
  type PageStatusFilter,
  type ReadyCheck,
  readyFlips,
} from "../status.js";
import { contentRef, keyOf, mapLimit, pageIndex, pageRef, personName } from "./feedback.js";
import type { SigintClient } from "./transport.js";

const STATES = new Set<PageStatus["state"]>([
  "none",
  "needs-review",
  "changes-requested",
  "approved",
  "released",
]);

const stateOf = (s: string): PageStatus["state"] =>
  STATES.has(s as PageStatus["state"]) ? (s as PageStatus["state"]) : "none";

/** Who approved: active approvals and a maintainer's outright approval. */
const approversOf = (r: GetReviewStateResponse) =>
  r.decisions
    .filter((d) => d.verdict === "approve" || d.verdict === "override")
    .map((d) => personName(d.reviewer));

export async function listStatus(
  client: SigintClient,
  opts: {
    area?: "docs" | "blogs";
    project?: string;
    slug?: string;
    filter?: PageStatusFilter;
    repoRoot?: string;
  } = {},
): Promise<PageStatus[]> {
  const index = await pageIndex(client);
  const pages = [...index.values()].filter(
    (v) =>
      (!opts.area || v.area === opts.area) &&
      (!opts.project || v.project === opts.project) &&
      (!opts.slug || v.slug === opts.slug),
  );
  const { threads } = await client.listThreads({ state: "open" });
  const open = new Map<string, number>();
  for (const t of threads) {
    if (t.page) open.set(keyOf(t.page), (open.get(keyOf(t.page)) ?? 0) + 1);
  }
  const statuses = await mapLimit(pages, 8, async (v: VersionSummary) => {
    const ref = contentRef(v, index);
    const r = await client.getReviewState({ page: pageRef(ref) });
    const summary = {
      state: stateOf(r.state),
      openComments: open.get(keyOf(v)) ?? 0,
      readyWithoutApproval: r.readyWithoutApproval,
    };
    const status: PageStatus = {
      ref,
      page: pageKey(ref),
      title: v.title,
      status: r.status || v.status || "draft",
      state: summary.state,
      approvers: approversOf(r),
      pendingRequired: r.pendingRequired.map((p) => p.email || p.userId),
      openComments: summary.openComments,
      next: nextStep(summary),
      path: opts.repoRoot ? sourcePathForRef(opts.repoRoot, ref) : undefined,
    };
    return { status, summary };
  });
  return statuses
    .filter(({ summary }) => matchesFilter(summary, opts.filter ?? "awaiting-ready"))
    .map(({ status }) => status);
}

/**
 * For each page this branch moves to `ready`, whether sigint has an active
 * approval of it. A page sigint doesn't know yet (not on main) has none.
 */
export async function checkReady(
  client: SigintClient,
  repoRoot: string,
  base: string,
): Promise<ReadyCheck[]> {
  return mapLimit(readyFlips(repoRoot, base), 8, async ({ path, ref }) => {
    const page = pageKey(ref);
    try {
      const r = await client.getReviewState({ page: pageRef(ref) });
      const approvers = approversOf(r);
      return { path, page, approved: approvers.length > 0 || r.state === "approved", approvers };
    } catch (e) {
      if (ConnectError.from(e).code !== Code.NotFound) throw e;
      return { path, page, approved: false, approvers: [] };
    }
  });
}
