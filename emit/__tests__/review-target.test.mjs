// The review bundle (ADR-0004) over a fixture repository: the manifest matches its
// published schema and the files it lists, and each page keeps its constructs as
// named elements whose anchors are the version manifest's sections.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import { entryFor } from "../../site/src/content-core/pipeline.mjs";
import { buildReviewBundle, SCHEMA_VERSION } from "../targets/review.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(HERE, "fixtures", "review");
const PAGE = join(FIXTURE, "content/demo/how-to/001-fixture-page/index.md");
const SCHEMA = JSON.parse(
  readFileSync(join(HERE, "..", "schema", "review-manifest.v1.schema.json"), "utf8"),
);
const SOURCE = {
  sha: "0123456789abcdef0123456789abcdef01234567",
  commitTime: "2026-12-03T10:00:00+01:00",
};

let out;
let manifest;
let page;

const read = (path) => readFileSync(join(out, path));
const elements = (node, name, acc = []) => {
  if (node.type === "element" && (!name || node.tagName === name)) acc.push(node);
  for (const child of node.children ?? []) elements(child, name, acc);
  return acc;
};
const listFiles = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(dir, join(e.parentPath, e.name)))
    .sort();

beforeAll(async () => {
  out = join(mkdtempSync(join(tmpdir(), "review-test-")), "bundle");
  await buildReviewBundle({ repoRoot: FIXTURE, out, companions: false, source: SOURCE });
  manifest = JSON.parse(read("manifest.json"));
  page = JSON.parse(read("pages/docs/demo/how-to/fixture-page/page.json"));
});

afterAll(() => rmSync(dirname(out), { recursive: true, force: true }));

describe("manifest.json", () => {
  test("validates against the published schema", () => {
    const ajv = new Ajv2020({ strict: true, allErrors: true });
    const validate = ajv.compile(SCHEMA);
    expect(validate(manifest) || validate.errors).toBe(true);
  });

  test("carries the schema version and the source commit", () => {
    expect(manifest.schema_version).toBe(SCHEMA_VERSION);
    expect(manifest.git_sha).toBe(SOURCE.sha);
    expect(manifest.commit_time).toBe(SOURCE.commitTime);
  });

  test("lists every other file once, with its SHA-256 and size", () => {
    const listed = manifest.files.map((f) => f.path);
    expect(listed).toEqual([...listed].sort());
    expect(listed).not.toContain("manifest.json");
    expect(listFiles(out).filter((p) => p !== "manifest.json")).toEqual(listed);
    for (const f of manifest.files) {
      const data = read(f.path);
      expect(createHash("sha256").update(data).digest("hex")).toBe(f.sha256);
      expect(data.length).toBe(f.bytes);
    }
  });

  test("tags a page's files with its identity, content hash and status", () => {
    const entry = entryFor(PAGE, FIXTURE);
    const own = manifest.files.filter((f) => f.slug === "fixture-page");
    expect(own.map((f) => f.kind).sort()).toEqual(["page", "snippet", "source"]);
    for (const f of own) {
      expect(f).toMatchObject({
        area: "docs",
        project: "demo",
        bucket: "how-to",
        content_hash: entry.contentHash,
        status: "draft",
      });
    }
    const shared = manifest.files.filter((f) => ["nav", "compat", "architecture"].includes(f.kind));
    expect(shared.map((f) => f.path)).toEqual([
      "architecture/dist/model.json",
      "architecture/dist/trestle-context.json",
      "compatibility/demo/compatibility.json",
      "nav/demo/nav.json",
      "nav/demo/nav.yml",
    ]);
    for (const f of shared) expect(f.slug).toBeNull();
  });

  test("includes pages in every status", () => {
    const statuses = Object.fromEntries(manifest.pages.map((p) => [p.slug, p.status]));
    expect(statuses).toEqual({ "fixture-page": "draft", "fixture-post": "private" });
  });
});

describe("page.json", () => {
  test("carries the version manifest's sections and Merkle hashes", () => {
    const entry = entryFor(PAGE, FIXTURE);
    expect(page.schema_version).toBe(SCHEMA_VERSION);
    expect(page.content_hash).toBe(entry.contentHash);
    expect(page.root_hash).toBe(entry.rootHash);
    expect(page.tree.subtree_hash).toBe(entry.rootHash);
    expect(page.sections).toEqual(
      entry.sections.map((s) => ({
        anchor: s.anchorSlug,
        fingerprint: s.fingerprint,
        heading: s.headingText,
        level: s.headingLevel,
        order: s.ordinal,
        parent: s.parentAnchorSlug,
        depth_path: s.depthPath,
        node_hash: s.nodeHash,
        subtree_hash: s.subtreeHash,
        text: s.plainText,
        char_len: s.charLen,
      })),
    );
  });

  test("gives each section's heading its anchor as the id", () => {
    const ids = elements(page.hast)
      .filter((e) => /^h[1-6]$/.test(e.tagName))
      .map((e) => e.properties.id);
    const anchors = page.sections.map((s) => s.anchor).filter((a) => a !== "__preamble__");
    expect(ids).toEqual(anchors);
    expect(ids).toContain("read-a-table-1");
  });

  test("keeps the custom constructs as named elements", () => {
    const [journey] = elements(page.hast, "journey");
    expect(elements(journey, "journey-step")).toHaveLength(2);
    expect(elements(page.hast, "likec4-view")[0].properties).toMatchObject({
      viewId: "demoView",
      alt: "The demo view, in words",
    });
    expect(elements(page.hast, "trestle-diagram")[0].properties).toMatchObject({
      ref: "demo-env",
      env: "demo-env",
      snapshot: "envs/demo-env/diagram.trestle-graph.json",
    });
    expect(elements(page.hast, "compatibility-grid")[0].properties).toMatchObject({
      project: "demo",
      table: "asset:lakehouse.table",
    });
    expect(elements(page.hast, "directive")[0].properties).toEqual({
      name: "tip",
      kind: "container",
    });
    // The rendered table is the marker's body; the element replaces it.
    expect(elements(page.hast, "table")).toHaveLength(0);
  });

  test("keeps a snippet's reference on its code block and its full source in the bundle", () => {
    const [snippet, plain] = elements(page.hast, "code-block");
    const path = "content/demo/how-to/001-fixture-page/snippets/demo.py";
    const source = readFileSync(join(FIXTURE, path), "utf8");
    expect(snippet.properties).toMatchObject({
      lang: "python",
      meta: null,
      file: path,
      start: "docs-read-start",
      end: "docs-read-end",
      startLine: 6,
      endLine: 7,
      fileHash: createHash("sha256").update(source).digest("hex"),
    });
    expect(snippet.children).toEqual([
      { type: "text", value: "rows = [1, 2, 3]\nprint(sum(rows))" },
    ]);
    expect(plain.properties).toEqual({ lang: "sql", meta: null });
    expect(page.snippets).toHaveLength(1);
    expect(String(read(page.snippets[0].bundle_path))).toBe(source);
  });
});

describe("render data", () => {
  const data = (name, prop = "data") => JSON.parse(elements(page.hast, name)[0].properties[prop]);

  test("a compatibility grid carries its report, with host-neutral links", () => {
    const grid = data("compatibility-grid");
    expect(grid.id).toBe("asset:lakehouse.table");
    expect(grid.columns.map((c) => c.key)).toEqual(["spark"]);
    expect(grid.journeys).toHaveLength(1);
    const [cell] = grid.journeys[0].variants;
    expect(cell.bucket).toBe("draft");
    expect(cell.proofs[0]).toMatchObject({
      href: "page:docs/demo/how-to/fixture-page#read-a-table",
      script: "script:content/demo/how-to/001-fixture-page/snippets/demo.py",
      draft: true,
    });
  });

  test("a Trestle diagram carries its snapshot, its files and the refs its nodes use", () => {
    const trestle = data("trestle-diagram");
    expect(trestle.snapshot.graph.nodes.map((n) => n.id)).toEqual(["catalog"]);
    expect(trestle.files).toEqual({
      "compose.yaml": "services:\n  catalog:\n    image: demo/catalog:1.0\n",
    });
    expect(trestle.refs.roles).toEqual({
      data_catalog: { concept: "demoCatalogCapability", scope: "full" },
    });
    expect(Object.keys(trestle.refs.concepts).sort()).toEqual([
      "demoCatalog",
      "demoCatalogCapability",
      "demoTable",
    ]);
    expect(trestle.refs.concepts.demoCatalog).toMatchObject({
      title: "Demo catalog",
      kindLabel: "Implementation",
      summary: "A catalog for the fixture.",
      href: "model:demoCatalog",
      assets: ["demoTable"],
    });
  });

  // The layout comes from the site's LikeC4 CLI, as on CI's content job.
  test.skipIf(!existsSync(join(HERE, "..", "..", "site", "node_modules", ".bin", "likec4")))(
    "a LikeC4 view carries its layouted view and only the elements it draws",
    () => {
      const dump = data("likec4-view", "view");
      expect(dump._stage).toBe("layouted");
      expect(Object.keys(dump.views)).toEqual(["demoView"]);
      expect(dump.views.demoView.nodes.length).toBeGreaterThan(0);
      expect(Object.keys(dump.elements).sort()).toEqual(["client", "demo", "demo.api"]);
      expect(Object.keys(dump.relations)).toHaveLength(1);
    },
  );
});

test("the same tree gives a byte-identical bundle", async () => {
  const again = join(mkdtempSync(join(tmpdir(), "review-test-")), "bundle");
  try {
    await buildReviewBundle({ repoRoot: FIXTURE, out: again, companions: false, source: SOURCE });
    const files = listFiles(out);
    expect(listFiles(again)).toEqual(files);
    for (const f of files) expect(readFileSync(join(again, f)).equals(read(f))).toBe(true);
  } finally {
    rmSync(dirname(again), { recursive: true, force: true });
  }
});

// The real repository, companions included: what a reader's site gets for each
// page lands beside it, private pages too. Needs uv (the scripts index) and the
// site's LikeC4 CLI, as CI's content job has.
const REPO = join(HERE, "..", "..");
const canEmitSites =
  Bun.which("uv") !== null && existsSync(join(REPO, "site", "node_modules", "likec4"));

test.skipIf(!canEmitSites)(
  "the repository's bundle carries every page's companions",
  async () => {
    const { manifest: real, files } = await buildReviewBundle({ source: SOURCE });
    const ajv = new Ajv2020({ strict: true });
    expect(ajv.validate(SCHEMA, real) || ajv.errors).toBe(true);

    // R01 is private: never on the site, but a reviewer still sees its twin.
    const r01 = JSON.parse(
      String(
        files.get("pages/docs/unitycatalog/reference/features-and-limitations/page.json").data,
      ),
    );
    expect(r01.status).toBe("private");
    expect(r01.companions.map((c) => c.kind).sort()).toEqual(["emitted", "llms", "md_twin"]);

    const kinds = new Set(real.files.map((f) => f.kind));
    for (const kind of ["page", "snippet", "md_twin", "script", "env", "llms", "emitted", "nav"])
      expect(kinds).toContain(kind);
  },
  120_000,
);
