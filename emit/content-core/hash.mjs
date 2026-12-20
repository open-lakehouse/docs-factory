/**
 * Node-only line hashing for the content pipeline.
 *
 * Split out from normalize.mjs so normalize.mjs stays Node-free: a top-level
 * `node:crypto` import there would break any browser bundle that imports it.
 */
import { createHash } from "node:crypto";

/**
 * Hash of a single source line for code re-anchoring: sha256 of the line with
 * BOTH leading and trailing whitespace trimmed, first 16 hex chars. Trimming
 * leading whitespace makes the hash dedent-invariant: the browser hashes the
 * rendered (dedented) line while the server re-anchor hashes the full indented
 * source line, so both must ignore indentation to agree. Matches the browser's
 * async SubtleCrypto implementation (content-ref.ts hashLine) and the server's
 * anchor.ts hashLine; a drift test asserts all three agree.
 */
export function hashLineSync(line) {
  return createHash("sha256").update(line.trim()).digest("hex").slice(0, 16);
}
