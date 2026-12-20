// Review status as agent work items. An approval is the signal to set
// `status: ready` (that merged to main is the release, ADR-0002), so "approved,
// not yet ready" is the actionable state; "ready without approval" fails check-ready.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { create } from "@bufbuild/protobuf";
import { splitFrontmatter } from "../../../site/src/content-core/frontmatter.mjs";
import { docIdentity } from "../../../site/src/content-core/identity.mjs";
import {
  ContentArea,
  type ContentRef,
  ContentRefSchema,
} from "./gen/docs_factory/review/v1/messages_pb.js";

export type PageStatusFilter = "awaiting-ready" | "unapproved-ready" | "in-review" | "all";

export interface PageStatus {
  ref: ContentRef;
  page: string;
  title: string;
  /** Frontmatter status of the latest registered version. */
  status: string;
  state: "none" | "needs-review" | "changes-requested" | "approved" | "released";
  approvers: string[];
  pendingRequired: string[];
  openComments: number;
  /** What an agent (or author) should do next, if anything. */
  next?: string;
  /** Repo-relative source file in this checkout. */
  path?: string;
}

/** What olai-sigint knows of a page's review, for `next` and the filters. */
export interface ReviewSummary {
  state: PageStatus["state"];
  openComments: number;
  readyWithoutApproval: boolean;
}

export function nextStep(s: ReviewSummary): string | undefined {
  if (s.state === "approved") {
    return s.openComments > 0
      ? `approved; address the ${s.openComments} open thread(s), then set \`status: ready\``
      : "approved; set `status: ready` in the frontmatter to release it";
  }
  if (s.readyWithoutApproval) return "released without an approval; ask a reviewer to approve";
  if (s.state === "changes-requested") return "changes requested; see list_feedback";
  return undefined;
}

export function matchesFilter(s: ReviewSummary, filter: PageStatusFilter): boolean {
  switch (filter) {
    case "awaiting-ready":
      return s.state === "approved";
    case "unapproved-ready":
      return s.readyWithoutApproval;
    case "in-review":
      return s.state === "needs-review" || s.state === "changes-requested";
    case "all":
      return true;
  }
}

/** A page whose frontmatter moved to `ready` between `base` and the working tree. */
export interface ReadyFlip {
  path: string;
  ref: ContentRef;
}

function statusAt(repoRoot: string, rev: string, path: string): string | undefined {
  try {
    const raw = execFileSync("git", ["show", `${rev}:${path}`], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return (splitFrontmatter(raw).meta as { status?: string }).status ?? "draft";
  } catch {
    return undefined; // new file
  }
}

/** Content refs whose page became `ready` since `base` (merge-base diff). */
export function readyFlips(repoRoot: string, base: string): ReadyFlip[] {
  const changed = execFileSync(
    "git",
    ["diff", "--name-only", "--diff-filter=AM", `${base}...HEAD`, "--", "content", "blogs"],
    { cwd: repoRoot, encoding: "utf8" },
  )
    .split("\n")
    .filter((p) => /\.mdx?$/.test(p));
  const flips: ReadyFlip[] = [];
  for (const path of changed) {
    const abs = join(repoRoot, path);
    if (!existsSync(abs)) continue;
    const now = splitFrontmatter(readFileSync(abs, "utf8")).meta as { status?: string };
    if (now.status !== "ready" || statusAt(repoRoot, base, path) === "ready") continue;
    const ref = refForPath(path, now);
    if (ref) flips.push({ path, ref });
  }
  return flips;
}

function refForPath(path: string, meta: Record<string, unknown>): ContentRef | undefined {
  const id = docIdentity(path, meta);
  if (id.area === "blogs")
    return create(ContentRefSchema, { area: ContentArea.BLOGS, slug: id.slug });
  if (!id.project || !id.bucket || !id.slug) return undefined;
  return create(ContentRefSchema, {
    area: ContentArea.DOCS,
    project: id.project,
    bucket: id.bucket,
    slug: id.slug,
  });
}

export interface ReadyCheck {
  path: string;
  page: string;
  approved: boolean;
  approvers: string[];
}
