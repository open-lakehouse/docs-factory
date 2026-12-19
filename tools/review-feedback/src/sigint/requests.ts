// Content requests from sigint. Reading them is the agent's; marking one done
// is a reviewer's there, so the agent asks for it instead.
import { ConfigError } from "../config.js";
import type { ContentRequest } from "../gen/olai/sigint/v1/review_pb.js";
import type { FeedbackRequest, RequestFilter, RequestKind } from "../requests.js";
import { personName } from "./feedback.js";
import type { SigintClient } from "./transport.js";

const STATUSES: Record<RequestFilter, string[]> = {
  accepted: ["accepted"],
  open: ["open", "accepted"],
  all: [],
};

const STATUS = new Set<FeedbackRequest["status"]>(["open", "accepted", "declined", "done"]);

export function toFeedbackRequest(r: ContentRequest): FeedbackRequest {
  return {
    id: r.id,
    kind: r.kind === "journey" ? "journey" : "page",
    area: r.area === "blogs" ? "blogs" : "docs",
    project: r.project,
    placement: r.placement,
    diataxis: r.diataxis || undefined,
    title: r.title,
    body: r.bodyMd,
    status: STATUS.has(r.status as FeedbackRequest["status"])
      ? (r.status as FeedbackRequest["status"])
      : "open",
    requestedBy: personName(r.requestedBy),
    plannedId: r.plannedId,
    prUrl: r.prUrl,
  };
}

export async function listRequests(
  client: SigintClient,
  opts: { filter?: RequestFilter; project?: string; kind?: RequestKind } = {},
): Promise<FeedbackRequest[]> {
  const { requests } = await client.listContentRequests({
    statuses: STATUSES[opts.filter ?? "accepted"],
  });
  return requests
    .filter((r) => !opts.project || r.project === opts.project)
    .filter((r) => !opts.kind || (r.kind === "journey" ? "journey" : "page") === opts.kind)
    .map(toFeedbackRequest);
}

export function completeRequest(id: string, plannedId: string, prUrl?: string): never {
  const where = prUrl ? `${plannedId} in ${prUrl}` : plannedId;
  throw new ConfigError(
    `olai-sigint lets only reviewers mark a content request done, so request ${id} stays ` +
      `open: tell the reviewer it landed as ${where}, and they mark it done in the review app`,
  );
}
