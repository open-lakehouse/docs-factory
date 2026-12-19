// olai-sigint's ReviewService as plain Connect JSON over HTTP: a POST of the
// request's proto3 JSON to /olai.sigint.v1.ReviewService/<Method>, without
// Connect-Protocol-Version, the way docs-factory's CI calls RegisterManifest.
// Two ways in:
// - direct: a bearer the Apps proxy accepts, a person's Databricks CLI token
//   (U2M) or CI's federated one;
// - connection: a UC HTTP connection that signs in to sigint as the factory
//   App's service principal (M2M), called through the workspace's
//   external-function API. The Apps proxy refuses a sandbox's own credential,
//   and this keeps the principal's secret out of the sandbox.
import { execFile } from "node:child_process";
import {
  create,
  type DescMessage,
  fromJson,
  type JsonValue,
  type MessageInitShape,
  type MessageShape,
  toJson,
} from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import { ReviewService } from "../gen/olai/sigint/v1/review_pb.js";

const SERVICE = "olai.sigint.v1.ReviewService";

/** Sends one RPC's JSON body and returns the response's. */
export type Post = (method: string, body: JsonValue) => Promise<JsonValue>;

type Methods = typeof ReviewService.method;
type Rpc<M extends Methods[keyof Methods]> = (
  req: MessageInitShape<M["input"]>,
) => Promise<MessageShape<M["output"]>>;

export type SigintClient = { [K in keyof Methods]: Rpc<Methods[K]> };

export function sigintClient(post: Post): SigintClient {
  const client: Record<string, unknown> = {};
  for (const [key, method] of Object.entries(ReviewService.method)) {
    const input = method.input as DescMessage;
    const output = method.output as DescMessage;
    client[key] = async (req: MessageInitShape<DescMessage>) => {
      const body = toJson(input, create(input, req));
      // A field sigint adds later must not break an older copy of the tool.
      return fromJson(output, await post(method.name, body), { ignoreUnknownFields: true });
    };
  }
  return client as SigintClient;
}

// Connect's JSON error codes, by their wire names.
const CODES: Record<string, Code> = {
  canceled: Code.Canceled,
  unknown: Code.Unknown,
  invalid_argument: Code.InvalidArgument,
  deadline_exceeded: Code.DeadlineExceeded,
  not_found: Code.NotFound,
  already_exists: Code.AlreadyExists,
  permission_denied: Code.PermissionDenied,
  resource_exhausted: Code.ResourceExhausted,
  failed_precondition: Code.FailedPrecondition,
  aborted: Code.Aborted,
  out_of_range: Code.OutOfRange,
  unimplemented: Code.Unimplemented,
  internal: Code.Internal,
  unavailable: Code.Unavailable,
  data_loss: Code.DataLoss,
  unauthenticated: Code.Unauthenticated,
};

/** A Connect error body (`{code, message}`) as a ConnectError, else undefined. */
export function connectErrorOf(text: string): ConnectError | undefined {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!body || typeof body !== "object") return undefined;
  const { code, message } = body as { code?: unknown; message?: unknown };
  if (typeof code !== "string" || !(code in CODES)) return undefined;
  return new ConnectError(typeof message === "string" ? message : code, CODES[code]);
}

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/** Calls sigint at `url` with the bearer `token()` returns. */
export function directPost(
  url: string,
  token: () => Promise<string>,
  fetchFn: Fetch = fetch,
): Post {
  const base = url.replace(/\/+$/, "");
  return async (method, body) => {
    const res = await fetchFn(`${base}/${SERVICE}/${method}`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${await token()}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
      // The Apps proxy answers a token it won't take with a redirect to the
      // workspace's login page; following it would hide that.
      redirect: "manual",
    });
    const text = await res.text();
    if (res.ok) return JSON.parse(text || "{}") as JsonValue;
    const err = connectErrorOf(text);
    if (err) throw err;
    if (res.status === 401 || res.status === 403 || (res.status >= 300 && res.status < 400)) {
      throw new ConnectError(
        `olai-sigint's Apps proxy refused the token (HTTP ${res.status}): the caller needs ` +
          "CAN_USE on the App, and a token whose scopes cover the App's (a Databricks CLI " +
          "login has all-apis)",
        Code.Unauthenticated,
      );
    }
    throw new ConnectError(`olai-sigint returned HTTP ${res.status}`, Code.Unavailable);
  };
}

/** Runs a command and resolves to its stdout; rejects with its stderr. */
export type Run = (cmd: string, args: string[]) => Promise<string>;

export const run: Run = (cmd, args) =>
  new Promise((resolve, reject) => {
    execFile(cmd, args, { maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) {
        const reason = stderr.trim() || error.message;
        reject(Object.assign(new Error(reason), { stdout, stderr }));
      } else {
        resolve(stdout);
      }
    });
  });

const profileArgs = (profile: string | undefined) => (profile ? ["--profile", profile] : []);

/**
 * A bearer from the Databricks CLI's login for `profile`: its U2M token, which
 * the CLI refreshes. Kept until a minute before it expires.
 */
export function cliToken(profile: string | undefined, runFn: Run = run): () => Promise<string> {
  let cached: { token: string; until: number } | undefined;
  return async () => {
    if (cached && Date.now() < cached.until) return cached.token;
    let out: string;
    try {
      out = await runFn("databricks", ["auth", "token", ...profileArgs(profile), "-o", "json"]);
    } catch (e) {
      throw new ConnectError(
        `the Databricks CLI has no token${profile ? ` for profile ${profile}` : ""} ` +
          `(${(e as Error).message.split("\n")[0]}); run \`databricks auth login` +
          `${profile ? ` --profile ${profile}` : ""}\``,
        Code.Unauthenticated,
      );
    }
    const { access_token, expiry } = JSON.parse(out) as { access_token?: string; expiry?: string };
    if (!access_token)
      throw new ConnectError("the Databricks CLI returned no token", Code.Unauthenticated);
    const expires = expiry ? Date.parse(expiry) : Number.NaN;
    cached = {
      token: access_token,
      until: Number.isFinite(expires) ? expires - 60_000 : Date.now() + 5 * 60_000,
    };
    return access_token;
  };
}

/**
 * Calls sigint through the UC HTTP connection `connection`, with the CLI's
 * credential for `profile` (a factory sandbox's `DEFAULT`), which needs USE
 * CONNECTION on it. The external-function API takes the headers and the body
 * as JSON strings and returns the upstream response's body.
 */
export function connectionPost(
  connection: string,
  profile: string | undefined,
  runFn: Run = run,
): Post {
  return async (method, body) => {
    const request = {
      connection_name: connection,
      method: "POST",
      path: `/${SERVICE}/${method}`,
      headers: JSON.stringify({ "content-type": "application/json" }),
      json: JSON.stringify(body),
    };
    let out: string;
    try {
      out = await runFn("databricks", [
        "api",
        "post",
        "/api/2.0/external-function",
        ...profileArgs(profile),
        "--json",
        JSON.stringify(request),
      ]);
    } catch (e) {
      const { stdout = "", message } = e as Error & { stdout?: string };
      throw (
        connectErrorOf(stdout) ??
        connectErrorOf(message.slice(message.indexOf("{"))) ??
        new ConnectError(`olai-sigint via connection ${connection}: ${message}`, Code.Unavailable)
      );
    }
    const err = connectErrorOf(out);
    if (err) throw err;
    return JSON.parse(out || "{}") as JsonValue;
  };
}
