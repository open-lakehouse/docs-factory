/**
 * A page body → the hast tree a review host renders (ADR-0004).
 *
 * The custom constructs stay named elements instead of being flattened, so a host
 * renders each with its own component: `journey` / `journey-step`,
 * `compatibility-grid` / `engine-coverage` / `engine-support`, `likec4-view`,
 * `trestle-diagram`, `code-block`, and `directive` for any other `:::` construct.
 * The element names and their properties are part of the bundle contract: renaming
 * one is a schema bump.
 *
 * With `views`, an element also carries what renders it without the repository,
 * as a JSON string (hast property values are primitives): `data` on the coverage
 * elements and `trestle-diagram`, `view` on `likec4-view`. content-core
 * view-data.mjs computes it, as the site's remark plugins do.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import GithubSlugger from "github-slugger";
import { toString as mdastToString } from "mdast-util-to-string";
import remarkDirective from "remark-directive";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { visit } from "unist-util-visit";
import {
  END_RE,
  FILE_RE,
  parseFenceMeta,
  resolveFence,
  START_RE,
} from "../../site/src/content-core/fences.mjs";
import { hashSource } from "../../site/src/content-core/frontmatter.mjs";
import {
  coverageElementData,
  likec4ViewDump,
  trestleData,
} from "../../site/src/content-core/view-data.mjs";
import { likec4Marker } from "../../site/src/plugins/lib/likec4-ref.mjs";
import { resolveTrestleRef, trestleMarker } from "../../site/src/plugins/lib/trestle-ref.mjs";
import remarkDirectiveProseGuard from "../../site/src/plugins/remark-directive-prose-guard.mjs";
import { collapseCoverageEmbeds } from "../../site/src/plugins/remark-engine-coverage.mjs";
import { splitSteps } from "../../site/src/plugins/remark-journey.mjs";

const COVERAGE_ELEMENTS = {
  "compat-grid": "compatibility-grid",
  "engine-coverage": "engine-coverage",
  "engine-support": "engine-support",
};
const DIRECTIVE_KIND = {
  containerDirective: "container",
  leafDirective: "leaf",
  textDirective: "text",
};

function setElement(node, hName, hProperties = {}, hChildren) {
  // A code node's handler adds `language-*`; `lang` says it already.
  node.data = { ...node.data, hName, hProperties: { className: undefined, ...hProperties } };
  if (hChildren) node.data.hChildren = hChildren;
}

const snippetMeta = (meta = "") =>
  meta.replace(FILE_RE, "").replace(START_RE, "").replace(END_RE, "").replace(/\s+/g, " ").trim();

const jsonProp = (value) => (value == null ? undefined : JSON.stringify(value));

/** The snapshot at `abs` with the files it lists, or null when it isn't there. */
function readTrestle(abs, context) {
  if (!existsSync(abs)) return null;
  const snapshot = JSON.parse(readFileSync(abs, "utf8"));
  const files = {};
  for (const path of [...(snapshot.files ?? [])].sort()) {
    const file = resolve(dirname(abs), path);
    if (existsSync(file)) files[path] = readFileSync(file, "utf8");
  }
  return trestleData({ snapshot, files, context });
}

function stripPositions(node) {
  delete node.position;
  for (const child of node.children ?? []) stripPositions(child);
  return node;
}

/**
 * Render `body` (frontmatter already split off) for the page at `pagePath`.
 * Returns the hast root and the local images it references (repo-relative paths),
 * which the bundle carries beside the page.
 *
 * Heading ids come from one github-slugger over every heading in document order,
 * as rehype-slug does on the site and `extractHeadings` does for the sections, so
 * each section anchor is the id of its heading here.
 *
 * `views` supplies the render data: `compat(project)` (a compatibility.json or
 * null), `likec4()` (a layouted LikeC4 dump or null, called only for a page with
 * a view), and `trestleContext` (trestle-context.json).
 */
export function pageHast(body, { pagePath, repoRoot, project = null, envsDir, views = null }) {
  const pageDir = dirname(pagePath);
  const repoPath = (abs) => relative(repoRoot, abs);
  const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkDirective)
    .use(remarkDirectiveProseGuard);
  const tree = processor.runSync(processor.parse(body));
  // Before the transforms below: the markers are HTML comments, which hast drops.
  collapseCoverageEmbeds(tree, project ?? "");

  const slugger = new GithubSlugger();
  visit(tree, "heading", (node) => {
    const text = mdastToString(node).trim();
    if (!text) return;
    node.data = {
      ...node.data,
      hProperties: { ...node.data?.hProperties, id: slugger.slug(text) },
    };
  });

  const images = [];
  visit(tree, (node) => {
    if (node.type === "image" && node.url && !/^[a-z][a-z0-9+.-]*:|^\/|^#/i.test(node.url)) {
      const abs = resolve(pageDir, node.url.split(/[?#]/)[0]);
      if (existsSync(abs)) {
        const path = repoPath(abs);
        images.push(path);
        node.data = { ...node.data, hProperties: { ...node.data?.hProperties, bundlePath: path } };
      }
      return;
    }

    if (node.type === "code") {
      const likec4 = likec4Marker(node);
      if (likec4) {
        const view = views && likec4ViewDump(views.likec4(), likec4.viewId);
        return setElement(node, "likec4-view", { ...likec4, view: jsonProp(view) }, []);
      }
      const trestle = trestleMarker(node);
      if (trestle) {
        const { env, snapshot } = resolveTrestleRef(trestle.ref, { envsDir, pageDir });
        return setElement(
          node,
          "trestle-diagram",
          {
            ref: trestle.ref,
            env,
            snapshot: repoPath(snapshot),
            alt: trestle.alt,
            data: jsonProp(views && readTrestle(snapshot, views.trestleContext)),
          },
          [],
        );
      }
      const fence = parseFenceMeta(node.meta ?? "");
      if (!fence) {
        const text = { type: "text", value: node.value ?? "" };
        return setElement(
          node,
          "code-block",
          { lang: node.lang ?? null, meta: node.meta ?? null },
          [text],
        );
      }
      // A broken reference fails the bundle: snippetcheck gates main, so this is a bug.
      const abs = resolve(pageDir, fence.file);
      const source = readFileSync(abs, "utf8").replace(/\r\n/g, "\n");
      const resolved = resolveFence(source, { start: fence.start, end: fence.end });
      return setElement(
        node,
        "code-block",
        {
          lang: node.lang ?? null,
          // What's left of the meta: `title="…"`, `collapse`, `step="…"`.
          meta: snippetMeta(node.meta) || null,
          file: repoPath(abs),
          start: fence.start,
          end: fence.end,
          region: resolved.region ?? null,
          startLine: resolved.startLine,
          endLine: resolved.endLine,
          fileHash: hashSource(source),
        },
        [{ type: "text", value: resolved.text }],
      );
    }

    const kind = DIRECTIVE_KIND[node.type];
    if (!kind) return;
    const coverage = COVERAGE_ELEMENTS[node.name];
    if (coverage) {
      const props = { ...node.attributes };
      const data = views && coverageElementData(coverage, props, views.compat(props.project));
      return setElement(node, coverage, { ...props, data: jsonProp(data) });
    }
    if (node.name === "journey" && kind === "container") {
      node.children = splitSteps(node.children).map((step) => ({
        type: "journeyStep",
        data: { hName: "journey-step", hProperties: {} },
        children: [step.heading, ...step.body],
      }));
      return setElement(node, "journey", { ...node.attributes });
    }
    setElement(node, "directive", { ...node.attributes, name: node.name, kind });
  });

  const hast = unified().use(remarkRehype, { allowDangerousHtml: false }).runSync(tree);
  return { hast: stripPositions(hast), images: [...new Set(images)].sort() };
}
