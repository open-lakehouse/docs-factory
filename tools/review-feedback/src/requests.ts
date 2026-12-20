// Content requests as agent work: an ACCEPTED request is a slot to add to the
// backlog. The agent writes a `planned:` entry (with `request: <id>`) into the
// project's nav.yml section, or blogs/IDEAS.md. A journey request becomes a
// journey in architecture/journeys/ (with `request: <id>`) and a row of the
// named table in content/<project>/compatibility.yml instead. Marking a request
// done is a reviewer's step in olai-sigint.

export type RequestFilter = "accepted" | "open" | "all";
export type RequestKind = "page" | "journey";

export interface FeedbackRequest {
  id: string;
  kind: RequestKind;
  area: "docs" | "blogs";
  project?: string;
  /** Docs: the nav.yml section trail (`A › B`). Blogs: the series (or `Blog`).
   * Journeys: the id of a table in the project's compatibility.yml. */
  placement: string;
  diataxis?: string;
  title: string;
  body: string;
  status: "open" | "accepted" | "declined" | "done";
  requestedBy: string;
  plannedId?: string;
  prUrl?: string;
}
