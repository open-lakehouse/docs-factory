/**
 * remark-content-view — hand the custom constructs to @open-lakehouse/content-view
 * with the props the review bundle's hast elements carry (emit/review/hast.mjs),
 * so the review app and every bundle host render them with one component:
 *
 * - `::::journey` → `<Journey>` of `<JourneyStep>`s, each its heading then its body;
 * - a `compat:` embed → `<CompatibilityGrid>` / `<EngineCoverage>` /
 *   `<EngineSupport>` with the report as `data`;
 * - a ```` ```trestle <ref> ```` marker → `<TrestleDiagram>` with the snapshot,
 *   its files and refs as `data`;
 * - every other fence → `<CodeBlock>`, a snippet with its `file`, `region`,
 *   `startLine` and `endLine`.
 *
 * content-core view-data.mjs computes the data, as for the bundle. LikeC4 views
 * stay with remark-likec4-views, whose `<LikeC4View>` the site's adapter
 * renders with the package. Site-only: it runs before the plugins the docs
 * sites vendor (remark-journey, remark-trestle-views, remark-engine-coverage),
 * which then find nothing left to upgrade.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { coverageElementData, trestleData } from "../content-core/view-data.mjs";
import { LIKEC4_LANG } from "./lib/likec4-ref.mjs";
import { expressionAttr, injectImport, jsxFlow, stringAttr, walkTree } from "./lib/mdx-helpers.mjs";
import { resolveTrestleRef, trestleMarker } from "./lib/trestle-ref.mjs";
import { collapseCoverageEmbeds } from "./remark-engine-coverage.mjs";
import { splitSteps } from "./remark-journey.mjs";

const IMPORT_SOURCE = "@open-lakehouse/content-view";
const PROJECT_RE = /\/content\/([^/]+)\//;
const COVERAGE = {
  "compat-grid": "CompatibilityGrid",
  "engine-coverage": "EngineCoverage",
  "engine-support": "EngineSupport",
};
// remark-code-snippets' source anchors, which become CodeBlock props here.
const SRC_RE = /\bsrc(path|start|region)="([^"]*)"/g;

const readJson = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null);

function attrs(props) {
  return Object.entries(props)
    .filter(([, v]) => v != null && v !== "")
    .map(([k, v]) =>
      typeof v === "string" && !v.includes("\n") ? stringAttr(k, v) : expressionAttr(k, v),
    );
}

function trestleElement(node, { envsDir, pageDir, context }) {
  const marker = trestleMarker(node);
  const { env, snapshot } = resolveTrestleRef(marker.ref, { envsDir, pageDir });
  let data = null;
  if (existsSync(snapshot)) {
    const json = JSON.parse(readFileSync(snapshot, "utf8"));
    const files = {};
    for (const path of [...(json.files ?? [])].sort()) {
      const file = resolve(dirname(snapshot), path);
      if (existsSync(file)) files[path] = readFileSync(file, "utf8");
    }
    data = trestleData({ snapshot: json, files, context });
  }
  return jsxFlow("TrestleDiagram", {
    attributes: attrs({ alt: marker.alt, env, data: data && JSON.stringify(data) }),
  });
}

function codeElement(node) {
  const src = {};
  const meta = (node.meta ?? "")
    .replace(SRC_RE, (_, key, value) => {
      src[key] = value;
      return "";
    })
    .replace(/\s+/g, " ")
    .trim();
  const code = node.value ?? "";
  const startLine = src.start ? Number(src.start) : null;
  return jsxFlow("CodeBlock", {
    attributes: attrs({
      lang: node.lang,
      meta,
      file: src.path,
      region: src.region,
      startLine,
      endLine: startLine == null ? null : startLine + code.split("\n").length - 1,
      code,
    }),
  });
}

export default function remarkContentView({ repoRoot } = {}) {
  const envsDir = join(repoRoot, "envs");
  const contextPath = join(repoRoot, "architecture", "dist", "trestle-context.json");
  return (tree, file) => {
    const mdPath = file?.history?.[0] ?? file?.path ?? "";
    const pageDir = dirname(mdPath);
    const project = PROJECT_RE.exec(mdPath)?.[1] ?? null;
    const used = new Set();
    const use = (name) => used.add(name);

    // Coverage embeds sit at the top level, as their markers do.
    if (project) {
      collapseCoverageEmbeds(tree, project);
      const matrix = readJson(join(repoRoot, "content", project, "compatibility.json"));
      tree.children = tree.children.map((child) => {
        const name = child.type === "containerDirective" && COVERAGE[child.name];
        if (!name) return child;
        use(name);
        const props = child.attributes ?? {};
        const data = coverageElementData(
          { "compat-grid": "compatibility-grid" }[child.name] ?? child.name,
          props,
          matrix,
        );
        return jsxFlow(name, {
          attributes: attrs({ ...props, data: data && JSON.stringify(data) }),
        });
      });
    }

    // Fences first, journeys after: a journey's steps reuse its children, so
    // the code inside them has to be converted already.
    const context = readJson(contextPath) ?? {};
    walkTree(tree, (child, i, parent) => {
      if (child.type !== "code") return;
      if (trestleMarker(child)) {
        use("TrestleDiagram");
        parent.children[i] = trestleElement(child, { envsDir, pageDir, context });
        return;
      }
      // LikeC4 markers, and the docs-site emitter's Mermaid fallbacks after
      // them, stay for remark-likec4-views.
      if (
        child.lang === LIKEC4_LANG ||
        (child.lang === "mermaid" && child.meta?.trim() === "fallback")
      ) {
        return;
      }
      use("CodeBlock");
      parent.children[i] = codeElement(child);
    });
    walkTree(tree, (child, i, parent) => {
      if (child.type !== "containerDirective" || child.name !== "journey") return;
      use("Journey");
      use("JourneyStep");
      parent.children[i] = jsxFlow("Journey", {
        children: splitSteps(child.children ?? []).map((step) =>
          jsxFlow("JourneyStep", { children: [step.heading, ...step.body] }),
        ),
      });
    });

    injectImport(tree, { names: [...used].sort(), source: IMPORT_SOURCE, used: used.size > 0 });
  };
}
