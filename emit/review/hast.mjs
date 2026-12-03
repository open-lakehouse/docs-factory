/**
 * A page body → the hast tree a review host renders (ADR-0004).
 *
 * The custom constructs stay named elements instead of being flattened, so a host
 * renders each with its own component: `journey` / `journey-step`,
 * `compatibility-grid` / `engine-coverage` / `engine-support`, `likec4-view`,
 * `trestle-diagram`, `code-block`, and `directive` for any other `:::` construct.
 * The element names and their properties are part of the bundle contract: renaming
 * one is a schema bump.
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
import { parseFenceMeta, resolveFence } from "../../site/src/content-core/fences.mjs";
import { hashSource } from "../../site/src/content-core/frontmatter.mjs";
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
 */
export function pageHast(body, { pagePath, repoRoot, project = null, envsDir }) {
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
      if (likec4) return setElement(node, "likec4-view", likec4, []);
      const trestle = trestleMarker(node);
      if (trestle) {
        const { env, snapshot } = resolveTrestleRef(trestle.ref, { envsDir, pageDir });
        return setElement(
          node,
          "trestle-diagram",
          { ref: trestle.ref, env, snapshot: repoPath(snapshot), alt: trestle.alt },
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
    if (COVERAGE_ELEMENTS[node.name]) {
      return setElement(node, COVERAGE_ELEMENTS[node.name], { ...node.attributes });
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
