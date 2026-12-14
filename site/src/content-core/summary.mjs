/** A LikeC4 element's one-line summary, browser-safe (projection.mjs isn't). */

const text = (v) => (typeof v === "string" ? v : (v?.txt ?? "")).replace(/\s+/g, " ").trim();

function firstSentence(s) {
  const m = s.match(/^.*?[.!?](?=\s|$)/);
  return m ? m[0] : s;
}

/** An element's one-line summary: its `summary`, else its description's first sentence. */
export function elementSummary(el) {
  return text(el?.summary) || firstSentence(text(el?.description)) || null;
}
