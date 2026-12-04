#!/usr/bin/env bun
/**
 * review — write the review bundle for the content at HEAD (ADR-0004).
 *
 *   bun targets/review.mjs [--out DIR] [--root DIR] [--no-companions]
 *   just emit review [--out DIR]
 *
 * Every page under content/ and every post under blogs/, in every status, becomes
 * a `page.json` (hast, sections with their Merkle hashes, snippet refs), its
 * source and its snippets' full sources. Each docs site adds what its readers get
 * for each page (emitDocs, with every page selected), each post its emitted
 * targets and `.md` twin. The nav trees, compatibility.json and
 * architecture/dist/ go in as well. `manifest.json`, written last, lists every
 * file with its SHA-256; emit/schema/review-manifest.v1.schema.json is its schema.
 *
 * Unlike the blog targets this isn't an `emitOne` target module: it renders the
 * whole repository, not one draft.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { splitFrontmatter } from "../../site/src/content-core/frontmatter.mjs";
import { resolveNav } from "../../site/src/content-core/nav.mjs";
import { entryFor, gitSha } from "../../site/src/content-core/pipeline.mjs";
import { walkBlogs, walkContent } from "../../site/src/content-core/walk.mjs";
import { blogLinkPlugins } from "../blog-links.mjs";
import { blogTargets, crossPostCanonical, emitOne, findThumbnail, readSidecar } from "../emit.mjs";
import remarkStripSourceMeta from "../plugins/remark-strip-source-meta.mjs";
import { pageHast } from "../review/hast.mjs";
import mdTwin from "./md-twin.mjs";

export const SCHEMA_VERSION = 1;
export const GENERATOR = "docs-factory/emit review";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const MEDIA_TYPES = [
  [/\.tar\.gz$/, "application/gzip"],
  [/\.json$/, "application/json"],
  [/\.mdx$/, "text/mdx"],
  [/\.md$/, "text/markdown"],
  [/\.txt$/, "text/plain"],
  [/\.py$/, "text/x-python"],
  [/\.sql$/, "application/sql"],
  [/\.(sc|scala)$/, "text/x-scala"],
  [/\.java$/, "text/x-java"],
  [/\.rs$/, "text/x-rust"],
  [/\.sh$/, "text/x-shellscript"],
  [/\.ya?ml$/, "application/yaml"],
  [/\.toml$/, "application/toml"],
  [/\.xml$/, "application/xml"],
  [/\.(m?js)$/, "text/javascript"],
  [/\.css$/, "text/css"],
  [/\.html$/, "text/html"],
  [/\.png$/, "image/png"],
  [/\.jpe?g$/, "image/jpeg"],
  [/\.webp$/, "image/webp"],
  [/\.avif$/, "image/avif"],
  [/\.gif$/, "image/gif"],
  [/\.svg$/, "image/svg+xml"],
];

export function mediaType(path) {
  return MEDIA_TYPES.find(([re]) => re.test(path))?.[1] ?? "application/octet-stream";
}

const sha256 = (data) => createHash("sha256").update(data).digest("hex");

function commitTime(repoRoot) {
  try {
    return execFileSync("git", ["show", "-s", "--format=%cI", "HEAD"], { cwd: repoRoot })
      .toString()
      .trim();
  } catch {
    return null;
  }
}

/** The files under `dir` a checkout has: tracked, or untracked and not ignored. */
function checkoutFiles(repoRoot, dir) {
  const abs = join(repoRoot, dir);
  if (!existsSync(abs)) return [];
  try {
    const out = execFileSync(
      "git",
      ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", dir],
      { cwd: repoRoot },
    ).toString();
    return out
      .split("\0")
      .filter(Boolean)
      .filter((p) => existsSync(join(repoRoot, p)))
      .sort();
  } catch {
    return readdirSync(abs, { recursive: true })
      .map((p) => join(dir, String(p)))
      .filter((p) => statSync(join(repoRoot, p)).isFile())
      .sort();
  }
}

/**
 * The model with every view laid out, as the site's LikeC4 runtime draws it:
 * `likec4 export json` without `--skip-layout`, relation ids made stable the
 * way architecture/dist/model.json's are, so the bundle stays a pure function
 * of the tree. Null without a model or the site's LikeC4 CLI.
 */
function layoutedModel(repoRoot) {
  const modelDir = join(repoRoot, "architecture", "model");
  const bin = join(REPO_ROOT, "site", "node_modules", ".bin", "likec4");
  if (!existsSync(modelDir) || !existsSync(bin)) return null;
  const tmp = mkdtempSync(join(tmpdir(), "review-likec4-"));
  try {
    const out = join(tmp, "model.json");
    execFileSync(bin, ["export", "json", "-o", out, modelDir], { stdio: "pipe" });
    execFileSync(
      process.execPath,
      [join(REPO_ROOT, "architecture", "scripts", "stable-relation-ids.mjs"), out],
      { stdio: "pipe" },
    );
    return JSON.parse(readFileSync(out, "utf8"));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** What pageHast needs for the render data, each source read once on first use. */
function viewSources(repoRoot) {
  const once = (load) => {
    let loaded = false;
    let value;
    return () => {
      if (!loaded) [loaded, value] = [true, load()];
      return value;
    };
  };
  const readJson = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null);
  const matrices = new Map();
  const contextPath = join(repoRoot, "architecture", "dist", "trestle-context.json");
  return {
    compat: (project) => {
      if (!project) return null;
      if (!matrices.has(project)) {
        matrices.set(project, readJson(join(repoRoot, "content", project, "compatibility.json")));
      }
      return matrices.get(project);
    },
    likec4: once(() => layoutedModel(repoRoot)),
    trestleContext: readJson(contextPath) ?? {},
  };
}

function pageKey(identity) {
  return identity.area === "docs"
    ? `${identity.project}/${identity.bucket}/${identity.slug}`
    : identity.slug;
}

function pageDir(identity) {
  return identity.area === "docs"
    ? `pages/docs/${identity.project}/${identity.bucket}/${identity.slug}`
    : `pages/blogs/${identity.slug}`;
}

function merkleNode(n) {
  return {
    key: n.key,
    kind: n.kind,
    node_hash: n.nodeHash,
    subtree_hash: n.subtreeHash,
    level: n.level,
    label: n.label,
    ...(n.anchorSlug !== undefined && { anchor: n.anchorSlug }),
    ...(n.snippetPath !== undefined && { snippet_path: n.snippetPath }),
    ...(n.snippetRegion !== undefined && { snippet_region: n.snippetRegion }),
    children: n.children.map(merkleNode),
  };
}

function section(s) {
  return {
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
  };
}

/** A companion's kind, from the per-page companions `emitDocs` reports. */
function companionIndex(companions) {
  const owners = new Map(); // path → { kind, keys: Set }
  const own = (path, kind, key) => {
    if (!path) return;
    const o = owners.get(path) ?? { kind, keys: new Set() };
    o.keys.add(key);
    owners.set(path, o);
  };
  for (const [key, c] of Object.entries(companions)) {
    own(c.page, "emitted", key);
    own(c.twin, "md_twin", key);
    for (const s of c.scripts) own(s, "script", key);
    own(c.environment, "env", key);
  }
  return owners;
}

/**
 * Build the review bundle in memory and write it to `out`, `manifest.json` last.
 * `companions: false` skips the docs sites and blog targets (which read the real
 * repository's sites, model and environments), for a fixture repository.
 * `source` overrides the git SHA and commit time.
 */
export async function buildReviewBundle({
  repoRoot = REPO_ROOT,
  out,
  companions = true,
  source = null,
} = {}) {
  const git = source ?? { sha: gitSha(repoRoot), commitTime: commitTime(repoRoot) };
  const files = new Map(); // bundle path → { data, kind, page }
  const add = (path, data, kind, page = null) => {
    if (files.has(path)) throw new Error(`review: ${path} is written twice`);
    files.set(path, { data, kind, page });
  };

  // 1. Pages.
  const paths = [
    ...walkBlogs(join(repoRoot, "blogs")),
    ...walkContent(join(repoRoot, "content")),
  ].sort();
  const pages = [];
  const views = viewSources(repoRoot);
  for (const absPath of paths) {
    const raw = readFileSync(absPath, "utf8");
    const { meta, body } = splitFrontmatter(raw);
    const entry = entryFor(absPath, repoRoot);
    const identity = {
      area: entry.area,
      project: entry.project ?? null,
      bucket: entry.bucket ?? null,
      slug: entry.slug,
    };
    const ref = {
      ...identity,
      content_hash: entry.contentHash,
      status: entry.frontmatterStatus || null,
    };
    const dir = pageDir(identity);
    const { hast, images } = pageHast(body, {
      pagePath: absPath,
      repoRoot,
      project: identity.project,
      envsDir: join(repoRoot, "envs"),
      views,
    });
    add(`${dir}/source.md`, raw, "source", ref);
    for (const s of entry.sources) add(`${dir}/sources/${s.path}`, s.text, "snippet", ref);
    for (const img of images)
      add(`${dir}/sources/${img}`, readFileSync(join(repoRoot, img)), "asset", ref);
    pages.push({ absPath, meta, entry, identity, ref, dir, hast, companions: [] });
  }
  const byKey = new Map(pages.map((p) => [`${p.identity.area}:${pageKey(p.identity)}`, p]));

  // 2. What readers get: each docs site's files, and each post's targets.
  if (companions) await addCompanions({ repoRoot, pages, byKey, add });

  // 3. Nav, compatibility, the model export.
  const docs = pages.filter((p) => p.identity.area === "docs");
  const projects = [...new Set(docs.map((p) => p.identity.project))].sort();
  for (const project of projects) {
    const navPath = join(repoRoot, "content", project, "nav.yml");
    if (existsSync(navPath)) {
      const raw = readFileSync(navPath, "utf8");
      const { tree, errors } = resolveNav(
        parseYaml(raw),
        docs.filter((p) => p.identity.project === project).map((p) => p.entry),
        docs.filter((p) => p.identity.project !== project).map((p) => p.entry),
      );
      if (errors.length) throw new Error(`content/${project}/nav.yml:\n  ${errors.join("\n  ")}`);
      add(`nav/${project}/nav.yml`, raw, "nav");
      add(
        `nav/${project}/nav.json`,
        json({ schema_version: SCHEMA_VERSION, project, tree }),
        "nav",
      );
    }
    const compatPath = join(repoRoot, "content", project, "compatibility.json");
    if (existsSync(compatPath)) {
      add(`compatibility/${project}/compatibility.json`, readFileSync(compatPath), "compat");
    }
  }
  for (const path of checkoutFiles(repoRoot, "architecture/dist")) {
    add(path, readFileSync(join(repoRoot, path)), "architecture");
  }

  // 4. page.json, once every companion is known.
  for (const p of pages) {
    const { entry, identity, ref, dir } = p;
    add(
      `${dir}/page.json`,
      json({
        schema_version: SCHEMA_VERSION,
        ...identity,
        title: entry.title,
        status: ref.status,
        frontmatter: p.meta,
        topics: entry.topics,
        content_hash: entry.contentHash,
        root_hash: entry.rootHash,
        source_path: relative(repoRoot, p.absPath),
        source: `${dir}/source.md`,
        sections: entry.sections.map(section),
        tree: merkleNode(entry.tree),
        snippets: entry.snippets.map((s) => ({
          path: s.path,
          region: s.region ?? null,
          start_line: s.startLine,
          end_line: s.endLine,
          file_hash: s.fileHash,
          bundle_path: `${dir}/sources/${s.path}`,
        })),
        companions: p.companions.sort((a, b) => a.path.localeCompare(b.path)),
        hast: p.hast,
      }),
      "page",
      ref,
    );
  }

  // 5. The manifest, then the files, manifest.json last.
  const entries = [...files.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([path, { data, kind, page }]) => {
      const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data, "utf8");
      return {
        path,
        sha256: sha256(bytes),
        bytes: bytes.length,
        media_type: mediaType(path),
        kind,
        area: page?.area ?? null,
        project: page?.project ?? null,
        bucket: page?.bucket ?? null,
        slug: page?.slug ?? null,
        content_hash: page?.content_hash ?? null,
        status: page?.status ?? null,
      };
    });
  const manifest = {
    schema_version: SCHEMA_VERSION,
    generator: GENERATOR,
    git_sha: git.sha,
    commit_time: git.commitTime,
    pages: pages
      .map((p) => ({
        ...p.identity,
        title: p.entry.title,
        status: p.ref.status,
        content_hash: p.entry.contentHash,
        root_hash: p.entry.rootHash,
        page: `${p.dir}/page.json`,
      }))
      .sort((a, b) => (a.page < b.page ? -1 : 1)),
    files: entries,
  };

  if (out) writeBundle(out, files, manifest);
  return { files, manifest };
}

function json(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function writeBundle(out, files, manifest) {
  if (existsSync(out)) {
    const stale = readdirSync(out);
    if (stale.length && !stale.includes("manifest.json"))
      throw new Error(`${out} is not empty and holds no review bundle; refusing to clear it`);
    rmSync(out, { recursive: true, force: true });
  }
  for (const [path, { data }] of files) {
    const dest = join(out, path);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, data);
  }
  writeFileSync(join(out, "manifest.json"), json(manifest));
}

async function addCompanions({ repoRoot, pages, byKey, add }) {
  const { emitDocs } = await import("../docs/emit-docs.mjs");
  const { DOCS_SITES } = await import("../docs/sites/index.mjs");

  for (const site of DOCS_SITES) {
    const { files, companions } = await emitDocs({ site, drafts: true, select: () => true });
    const owners = companionIndex(companions);
    const prefixes = Object.entries(companions).map(([key, c]) => [c.assetPrefix, key]);
    for (const [path, data] of [...files.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
      let kind = "site";
      let keys = [];
      const owner = owners.get(path);
      if (owner) {
        kind = owner.kind;
        keys = [...owner.keys];
      } else {
        const hit = prefixes.find(([prefix]) => path.startsWith(prefix));
        if (hit) {
          kind = "asset";
          keys = [hit[1]];
        } else if (path.includes("/trestle/")) {
          // Trestle snapshots and the files their nodes open, one copy per environment.
          kind = "diagram";
        }
      }
      const bundlePath = `companions/${site.name}/${path}`;
      const owned = keys.map((k) => byKey.get(`docs:${k}`)).filter(Boolean);
      add(bundlePath, data, kind, owned.length === 1 ? owned[0].ref : null);
      for (const p of owned) p.companions.push({ site: site.name, kind, path: bundlePath });
    }
    for (const [key, c] of Object.entries(companions)) {
      const page = byKey.get(`docs:${key}`);
      if (!c.llms || !page) continue;
      const path = `companions/${site.name}/llms/${key}.txt`;
      add(path, `${c.llms}\n`, "llms", page.ref);
      page.companions.push({ site: site.name, kind: "llms", path });
    }
  }

  // Posts: each target in their `target:` list, plus the `.md` twin. Web
  // component bundles are left out; they're the same build for every post.
  const tmp = mkdtempSync(join(tmpdir(), "emit-review-"));
  try {
    let likec4Exported = false;
    for (const p of pages.filter((q) => q.identity.area === "blogs")) {
      const draftDir = dirname(p.absPath);
      const listed = blogTargets(p.meta);
      const loaded = [];
      for (const name of listed) loaded.push([name, (await import(`./${name}.mjs`)).default]);
      const primary = loaded[0]?.[1] ?? null;
      const sidecar = readSidecar(draftDir);
      const thumbnail = findThumbnail(draftDir, p.meta);
      const render = async (target, frontmatterContext = {}) => {
        const r = await emitOne({
          inputPath: p.absPath,
          target,
          likec4OutDir: join(tmp, "likec4"),
          likec4Exported,
          assetsDir: draftDir,
          trestleUrlBase:
            target.trestleAssetBase && `${target.trestleAssetBase}/${p.identity.slug}`,
          frontmatterContext,
          plugins: [
            ...blogLinkPlugins({ repoRoot, siteUrl: target.siteUrl }),
            [remarkStripSourceMeta],
          ],
        });
        likec4Exported ||= r.likec4Dir != null;
        return r.output;
      };
      for (const [name, target] of loaded) {
        const existing = sidecar[name] ?? null;
        const output = await render(target, {
          canonical: crossPostCanonical(name, primary, sidecar),
          thumbnail: thumbnail && `./${thumbnail.filename}`,
          published: /^(\d{4}-\d{2}-\d{2})-/.exec(existing?.post_dir ?? "")?.[1] ?? null,
        });
        const path = `${p.dir}/emitted/${name}/${target.outputFile ?? `${p.identity.slug}.md`}`;
        add(path, output, "emitted", p.ref);
        p.companions.push({ site: name, kind: "emitted", path });
      }
      const path = `${p.dir}/emitted/md-twin/index.md`;
      add(path, await render(mdTwin), "md_twin", p.ref);
      p.companions.push({ site: "md-twin", kind: "md_twin", path });
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

function parseArgs(argv) {
  const args = { out: null, root: REPO_ROOT, companions: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const [flag, inline] = a.split(/=(.*)/s);
    const value = () => inline ?? argv[++i];
    if (flag === "--out") args.out = resolve(value());
    else if (flag === "--root") args.root = resolve(value());
    else if (flag === "--no-companions") args.companions = false;
    else
      throw new Error(`usage: bun targets/review.mjs [--out DIR] [--root DIR] [--no-companions]`);
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const sha = gitSha(args.root);
  const out = args.out ?? join(REPO_ROOT, "emit", "dist", "review", sha);
  const { manifest } = await buildReviewBundle({
    repoRoot: args.root,
    out,
    companions: args.companions,
  });
  const bytes = manifest.files.reduce((n, f) => n + f.bytes, 0);
  console.log(
    `review bundle ${manifest.git_sha}: ${manifest.pages.length} pages, ${manifest.files.length} files, ${(bytes / 1024 / 1024).toFixed(1)} MB → ${relative(process.cwd(), out) || "."}`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`review: ${err.stack ?? err.message}`);
    process.exitCode = 1;
  });
}
