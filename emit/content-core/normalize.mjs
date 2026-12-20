/**
 * Canonical text normalization + line hashing for the content pipeline.
 *
 * This is THE one implementation of the normalization contract that the render
 * side, the version manifest, the review bundle and review-feedback's locate
 * all depend on, so they cannot drift.
 *
 * DOM-free and Node-free, so a browser bundle can import it too. The line-hash
 * helper that needs `node:crypto` lives in the sibling hash.mjs.
 */

/**
 * Normalize prose for anchoring: lowercase, collapse runs of whitespace to a
 * single space, and trim. Used for section-body matching, quote selectors, and
 * heading fingerprints so a selection captured in the browser matches the text
 * the server re-anchors against.
 */
export function normalizeText(s) {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * A heading's re-anchor key: the normalized heading text. Identical to
 * {@link normalizeText} today (kept as a named export so call sites read as the
 * fingerprint contract rather than incidental normalization).
 */
export function fingerprint(headingText) {
  return normalizeText(headingText);
}
