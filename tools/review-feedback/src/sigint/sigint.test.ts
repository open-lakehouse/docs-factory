import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { JsonValue } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import { sigintBackend } from "../backend.js";
import { ConfigError } from "../config.js";
import {
  cliToken,
  connectErrorOf,
  connectionPost,
  directPost,
  type Post,
  type Run,
  sigintClient,
} from "./transport.js";

const PAGE = "content/delta/how-to/003-append-and-overwrite-data/index.md";
const SNIPPET = "content/delta/how-to/003-append-and-overwrite-data/snippets/write.py";
const SLUG = "append-and-overwrite-data";

const page = (status: string) =>
  `---\ntitle: Append\ndiataxis: how-to\nproject: delta\nstatus: ${status}\n---\n\n` +
  "## Append rows\n\nAdd a sixth order to the table:\n";

let repo: string;
let base: string;
const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
function write(path: string, text: string) {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), text);
}
const commit = (msg: string) => {
  git("add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--no-gpg-sign", "-m", msg);
};

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), "review-feedback-sigint-"));
  git("init", "-q");
  write(PAGE, page("draft"));
  write(SNIPPET, "import x\n\nhistory()\n");
  commit("base");
  base = git("rev-parse", "HEAD");
  write(PAGE, page("ready"));
  commit("flip");
});
afterAll(() => rmSync(repo, { recursive: true, force: true }));

const reviewer = { userId: "u1", email: "rev@example.com", displayName: "Rev" };
const agent = { userId: "5c42b790" };

const listContent = {
  pages: [
    {
      id: "v2",
      area: "docs",
      project: "delta",
      bucket: "how-to",
      slug: SLUG,
      title: "Append and overwrite",
      status: "draft",
    },
  ],
};
const getVersion = {
  version: listContent.pages[0],
  sections: [{ anchor: "append-rows", fingerprint: "append rows" }],
  history: [
    { id: "v2", gitSha: "b".repeat(40) },
    { id: "v1", gitSha: "a".repeat(40) },
  ],
};
const quoteThread = {
  id: "t-quote",
  page: { area: "docs", project: "delta", slug: SLUG },
  authoredVersionId: "v1",
  anchoredVersionId: "v2",
  sectionAnchor: "append-rows",
  selector: { textQuote: { exact: "Add a sixth order to the table", suffix: ":" } },
  anchorState: "exact",
  kind: "fix",
  state: "open",
  comments: [
    {
      id: "c1",
      author: reviewer,
      bodyMd: "Say which table.",
      createdAt: "2026-12-18T10:00:00Z",
      suggestion: {
        original: "Add a sixth order to the table",
        replacement: "Add a sixth order to the orders table",
        state: "open",
      },
    },
  ],
};
const codeThread = {
  id: "t-code",
  page: { area: "docs", project: "delta", slug: SLUG },
  authoredVersionId: "v2",
  selector: {
    codeRange: {
      path: `sources/${SNIPPET}`,
      startLine: 3,
      endLine: 3,
      lineHash: "",
    },
  },
  anchorState: "exact",
  state: "open",
  comments: [
    { id: "c2", author: reviewer, bodyMd: "Claimed?" },
    { id: "c3", author: agent, viaAgent: true, bodyMd: "Yes." },
  ],
};

/** The ConnectError `p` rejects with. */
const failure = (p: Promise<unknown>) =>
  p.then(
    () => {
      throw new Error("expected a rejection");
    },
    (e) => ConnectError.from(e),
  );

interface Call {
  method: string;
  body: Record<string, unknown>;
}

/** A sigint that answers from fixtures and records every call. */
function fake(answers: Record<string, (body: Record<string, unknown>) => unknown>) {
  const calls: Call[] = [];
  const post: Post = async (method, body) => {
    const b = (body ?? {}) as Record<string, unknown>;
    calls.push({ method, body: b });
    const answer = answers[method];
    if (!answer) throw new ConnectError(`unexpected ${method}`, Code.Unimplemented);
    return answer(b) as JsonValue;
  };
  return { calls, backend: sigintBackend({}, sigintClient(post)) };
}

const standard = () =>
  fake({
    ListContent: () => listContent,
    GetVersion: () => getVersion,
    ListThreads: (b) => ({
      threads: b.awaitingAgent ? [quoteThread] : [quoteThread, codeThread],
    }),
  });

describe("listFeedback", () => {
  test("maps sigint threads onto the checkout, with the bucket and the authored commit", async () => {
    const { backend } = standard();
    const threads = await backend.listFeedback({ state: "unresolved", repoRoot: repo });
    expect(threads.map((t) => [t.id, t.state])).toEqual([
      ["t-quote", "open"],
      ["t-code", "awaiting-reviewer"],
    ]);
    const [q, c] = threads;
    expect(q.page).toBe(`docs/delta/how-to/${SLUG}`);
    expect(q.title).toBe("Append and overwrite");
    expect(q.anchor).toMatchObject({
      scope: "section",
      heading: "append-rows",
      fingerprint: "append rows",
      quote: "Add a sixth order to the table",
    });
    expect(q.authoredGitSha).toBe("a".repeat(40));
    expect(q.location).toMatchObject({ path: PAGE, precision: "quote" });
    expect(q.suggestion).toMatchObject({ state: "open", match: { startLine: 10 } });
    expect(q.comments[0]).toMatchObject({
      id: "c1",
      author: "Rev (rev@example.com)",
      viaAgent: false,
      createdAt: "2026-12-18T10:00:00.000Z",
    });
    expect(c.anchor.code).toMatchObject({ path: SNIPPET, line: 3, endLine: 3 });
    expect(c.location).toMatchObject({ path: SNIPPET, startLine: 3, precision: "code-line" });
    expect(c.comments.map((x) => [x.id, x.author, x.viaAgent])).toEqual([
      ["c2", "Rev (rev@example.com)", false],
      ["c3", "5c42b790", true],
    ]);
  });

  test("open asks sigint for what an agent still has to answer", async () => {
    const { backend, calls } = standard();
    const threads = await backend.listFeedback({});
    expect(threads.map((t) => t.id)).toEqual(["t-quote"]);
    expect(calls.find((c) => c.method === "ListThreads")?.body).toEqual({
      state: "open",
      awaitingAgent: true,
    });
    // Without a checkout nothing is located, so no version is fetched.
    expect(calls.some((c) => c.method === "GetVersion")).toBe(false);
  });

  test("a page filter becomes sigint's PageRef", async () => {
    const { backend, calls } = standard();
    await backend.listFeedback({ project: "delta", slug: SLUG, state: "all" });
    expect(calls.find((c) => c.method === "ListThreads")?.body).toEqual({
      page: { area: "docs", project: "delta", slug: SLUG },
      state: "all",
    });
  });

  test("sigint has no model threads", async () => {
    const { backend } = standard();
    expect(backend.listFeedback({ area: "model" })).rejects.toBeInstanceOf(ConfigError);
  });
});

describe("getThread, reply, applied", () => {
  test("a comment id finds its thread through the list", async () => {
    const { backend } = fake({
      GetThread: () => {
        throw new ConnectError("no thread", Code.NotFound);
      },
      ListThreads: (b) => {
        expect(b).toEqual({ state: "all" });
        return { threads: [quoteThread, codeThread] };
      },
      ListContent: () => listContent,
    });
    expect((await backend.getThread("c3", {}))?.id).toBe("t-code");
    expect(await backend.getThread("nope", {})).toBeUndefined();
  });

  test("writes go out as an agent", async () => {
    const { backend, calls } = fake({
      Reply: () => ({
        thread: { ...quoteThread, comments: [...quoteThread.comments, { id: "c9" }] },
      }),
      SetSuggestionState: () => ({ thread: quoteThread }),
    });
    const thread = { id: "t-quote" } as Parameters<typeof backend.reply>[0];
    expect(await backend.reply(thread, "Fixed in #1.")).toEqual({ id: "c9" });
    await backend.markSuggestionApplied(thread);
    expect(calls.map((c) => [c.method, c.body])).toEqual([
      ["Reply", { threadId: "t-quote", bodyMd: "Fixed in #1.", asAgent: true }],
      ["SetSuggestionState", { threadId: "t-quote", state: "applied", asAgent: true }],
    ]);
  });
});

describe("status and check-ready", () => {
  const review = (state: string, decisions: unknown[] = [], extra: object = {}) => ({
    state,
    status: "draft",
    decisions,
    ...extra,
  });

  test("status maps the derived state, approvers and open threads", async () => {
    const { backend } = fake({
      ListContent: () => listContent,
      ListThreads: () => ({ threads: [quoteThread] }),
      GetReviewState: () =>
        review("approved", [
          { reviewer, verdict: "approve" },
          { reviewer: agent, verdict: "changes" },
        ]),
    });
    const [s] = await backend.listStatus({ repoRoot: repo });
    expect(s).toMatchObject({
      page: `docs/delta/how-to/${SLUG}`,
      state: "approved",
      approvers: ["Rev (rev@example.com)"],
      openComments: 1,
      path: PAGE,
      next: "approved; address the 1 open thread(s), then set `status: ready`",
    });
    expect(await backend.listStatus({ filter: "unapproved-ready" })).toEqual([]);
  });

  test("a flip to ready is approved only with an active approval", async () => {
    const answers = [
      review("approved", [{ reviewer, verdict: "override" }]),
      review("needs-review"),
    ];
    const { backend, calls } = fake({ GetReviewState: () => answers.shift() });
    expect(await backend.checkReady(repo, base)).toEqual([
      {
        path: PAGE,
        page: `docs/delta/how-to/${SLUG}`,
        approved: true,
        approvers: ["Rev (rev@example.com)"],
      },
    ]);
    expect(calls[0].body).toEqual({ page: { area: "docs", project: "delta", slug: SLUG } });
    expect((await backend.checkReady(repo, base))[0].approved).toBe(false);
  });

  test("a page sigint doesn't know yet has no approval", async () => {
    const { backend } = fake({
      GetReviewState: () => {
        throw new ConnectError("no such page", Code.NotFound);
      },
    });
    expect((await backend.checkReady(repo, base))[0]).toMatchObject({ approved: false });
  });
});

describe("content requests", () => {
  test("are filtered by kind and project here", async () => {
    const { backend, calls } = fake({
      ListContentRequests: () => ({
        requests: [
          {
            id: "r1",
            area: "docs",
            project: "delta",
            kind: "journey",
            title: "J",
            status: "accepted",
            requestedBy: reviewer,
          },
          { id: "r2", area: "docs", project: "unitycatalog", kind: "page", status: "accepted" },
        ],
      }),
    });
    const got = await backend.listRequests({ project: "delta", kind: "journey" });
    expect(got.map((r) => [r.id, r.kind, r.requestedBy])).toEqual([
      ["r1", "journey", "Rev (rev@example.com)"],
    ]);
    expect(calls[0].body).toEqual({ statuses: ["accepted"] });
  });

  test("completing one is a reviewer's: the agent is told what to say", async () => {
    const { backend } = fake({});
    expect(backend.completeRequest("r1", "H99", "https://github.com/x/y/pull/1")).rejects.toThrow(
      /only reviewers .* H99 in https:\/\/github.com\/x\/y\/pull\/1/,
    );
  });
});

describe("whoami", () => {
  test("a reviewer replies as an agent; a reader can't reply", async () => {
    const as = (v: object) => fake({ GetViewer: () => v }).backend.whoami();
    expect(await as({ person: reviewer, role: "reviewer" })).toMatchObject({
      label: "rev@example.com (reviewer; replies as an agent)",
      canReply: true,
    });
    expect(await as({ person: agent, role: "agent", viaAgent: true })).toMatchObject({
      label: "5c42b790 (agent)",
      canReply: true,
    });
    expect(await as({ person: reviewer })).toMatchObject({ canReply: false });
  });
});

describe("transport", () => {
  test("direct posts Connect JSON with the bearer, and maps Connect errors", async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const post = directPost(
      "https://sigint.example/",
      async () => "tok",
      async (url, init) => {
        seen.push({ url, init });
        return seen.length === 1
          ? new Response('{"role":"agent"}', { status: 200 })
          : new Response('{"code":"permission_denied","message":"replying needs an agent"}', {
              status: 403,
            });
      },
    );
    expect(await post("GetViewer", {})).toEqual({ role: "agent" });
    expect(seen[0].url).toBe("https://sigint.example/olai.sigint.v1.ReviewService/GetViewer");
    expect(seen[0].init.headers).toMatchObject({
      authorization: "Bearer tok",
      "content-type": "application/json",
    });
    expect(seen[0].init.redirect).toBe("manual");
    const err = await failure(post("Reply", {}));
    expect([err.code, err.rawMessage]).toEqual([Code.PermissionDenied, "replying needs an agent"]);
  });

  test("the Apps proxy's login redirect is an authentication failure", async () => {
    const post = directPost(
      "https://sigint.example",
      async () => "tok",
      async () => new Response("", { status: 302 }),
    );
    const err = await failure(post("GetViewer", {}));
    expect(err.code).toBe(Code.Unauthenticated);
  });

  test("the connection goes through external-function with string headers and body", async () => {
    const runs: string[][] = [];
    const runFn: Run = async (_cmd, args) => {
      runs.push(args);
      return '{"role":"agent"}';
    };
    const post = connectionPost("sigint_review_staging", "DEFAULT", runFn);
    expect(await post("GetViewer", { a: 1 })).toEqual({ role: "agent" });
    const [args] = runs;
    expect(args.slice(0, 5)).toEqual([
      "api",
      "post",
      "/api/2.0/external-function",
      "--profile",
      "DEFAULT",
    ]);
    expect(JSON.parse(args[6])).toEqual({
      connection_name: "sigint_review_staging",
      method: "POST",
      path: "/olai.sigint.v1.ReviewService/GetViewer",
      headers: '{"content-type":"application/json"}',
      json: '{"a":1}',
    });
  });

  test("a Connect error through the connection keeps its code", async () => {
    const runFn: Run = async () => '{"code":"not_found","message":"no thread"}';
    const err = await failure(connectionPost("c", undefined, runFn)("GetThread", {}));
    expect(err.code).toBe(Code.NotFound);
  });

  test("the CLI token is reused until shortly before it expires", async () => {
    let calls = 0;
    const expiry = new Date(Date.now() + 3_600_000).toISOString();
    const token = cliToken("p", async (_cmd, args) => {
      calls++;
      expect(args).toEqual(["auth", "token", "--profile", "p", "-o", "json"]);
      return JSON.stringify({ access_token: `t${calls}`, expiry });
    });
    expect([await token(), await token()]).toEqual(["t1", "t1"]);
    expect(calls).toBe(1);
  });

  test("only a known Connect code is an error body", () => {
    expect(connectErrorOf('{"code":"internal","message":"x"}')?.code).toBe(Code.Internal);
    expect(connectErrorOf('{"code":"nope"}')).toBeUndefined();
    expect(connectErrorOf("<html>")).toBeUndefined();
  });
});
