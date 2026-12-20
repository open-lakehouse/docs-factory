import { Code, ConnectError } from "@connectrpc/connect";

/**
 * A one-line, actionable message for an RPC failure. The transport's own
 * Unauthenticated messages already say how to sign in.
 */
export function describeError(e: unknown): string {
  const err = ConnectError.from(e);
  if (err.code === Code.PermissionDenied) {
    return `${err.rawMessage}. The caller may lack access to this content.`;
  }
  if (err.code === Code.Unavailable || err.code === Code.Unknown) {
    return `olai-sigint unreachable (${err.rawMessage})`;
  }
  return err.rawMessage;
}
