/**
 * The data a custom construct renders from, as `@open-lakehouse/content-view`
 * takes it. The review emitter puts it on the bundle's hast elements and the
 * site's remark plugins pass the same props, so both hosts give one component
 * the same input.
 *
 * Links are host-neutral strings, which a host maps to its own routes:
 * `page:<area>/<project>/<bucket>/<slug>[#anchor]`, `script:<repo path>`,
 * `model:<element id>`, or an absolute http(s) URL.
 *
 * Pure and browser-safe.
 */
import { coverageReports, tableReports } from "./coverage.mjs";
import { elementSummary } from "./summary.mjs";
import { buildTrestleRefs, nodeAssets, nodeConcepts } from "./trestle-refs.mjs";

/** @param {{project: string, bucket: string, slug: string}} page */
export function pageLink(page, anchor) {
  return `page:docs/${page.project}/${page.bucket}/${page.slug}${anchor ? `#${anchor}` : ""}`;
}

// Review keeps draft claims, as the review app's preview always has.
const REPORT_OPTIONS = {
  href: pageLink,
  scriptUrl: (gitPath) => (gitPath ? `script:${gitPath}` : null),
  drafts: true,
};

// A project without journeys yet has a compatibility.json without the lists.
const complete = (matrix) =>
  matrix ? { interfaces: [], tables: [], engines: [], journeys: [], ...matrix } : null;

/** The grid a `compat:<table>` or `compat:asset:<id>` embed shows, or null. */
export function compatGridData(matrix, table) {
  const m = complete(matrix);
  return (m && tableReports(m, REPORT_OPTIONS)[table]) ?? null;
}

/** One engine's coverage report, or null. */
export function engineCoverageData(matrix, engine) {
  const m = complete(matrix);
  return (m && coverageReports(m, REPORT_OPTIONS).find((r) => r.id === engine)) ?? null;
}

/** Every engine's report, in the matrix's order. */
export function engineSupportData(matrix) {
  const m = complete(matrix);
  return m ? coverageReports(m, REPORT_OPTIONS) : [];
}

/**
 * The `data` for a coverage element (`compatibility-grid`, `engine-coverage`,
 * `engine-support`) from its properties, or null when the matrix has none.
 */
export function coverageElementData(name, props, matrix) {
  if (name === "compatibility-grid") return compatGridData(matrix, props.table);
  if (name === "engine-coverage") return engineCoverageData(matrix, props.engine);
  if (name === "engine-support") return matrix ? engineSupportData(matrix) : null;
  return null;
}

const ancestors = (fqn) => fqn.split(".").map((_, i, parts) => parts.slice(0, i + 1).join("."));

/**
 * A layouted LikeC4 dump cut down to one view: the specification, the view, and
 * the elements (with their ancestors) and relations it draws. A deployment view
 * keeps the deployment model and the elements its instances deploy. Null when
 * the dump has no such view.
 */
export function likec4ViewDump(dump, viewId) {
  const view = dump?.views?.[viewId];
  if (!view) return null;
  const elementIds = new Set();
  const relationIds = new Set();
  const deployment = view._type === "deployment";
  for (const node of view.nodes ?? []) {
    const ref = node.modelRef ?? (deployment ? null : node.id);
    if (typeof ref === "string") for (const id of ancestors(ref)) elementIds.add(id);
  }
  for (const edge of view.edges ?? []) for (const id of edge.relations ?? []) relationIds.add(id);

  if (deployment) {
    for (const el of Object.values(dump.deployments?.elements ?? {})) {
      if (typeof el.element === "string")
        for (const id of ancestors(el.element)) elementIds.add(id);
    }
  }
  const pick = (all, ids) =>
    Object.fromEntries(Object.entries(all ?? {}).filter(([id]) => ids.has(id)));
  // Only a deployment view draws the deployment model; the others keep its
  // sections, empty, so the dump keeps its shape.
  const deployments =
    dump.deployments &&
    (deployment
      ? dump.deployments
      : Object.fromEntries(Object.keys(dump.deployments).map((k) => [k, {}])));
  return {
    ...dump,
    elements: pick(dump.elements, elementIds),
    relations: pick(dump.relations, relationIds),
    views: { [viewId]: view },
    ...(deployments && { deployments }),
    manualLayouts: {},
  };
}

/**
 * Model ids a snapshot's nodes point at: each node's implementation, the
 * concept its role maps to, and the asset kinds the implementation manages.
 */
function snapshotConcepts(snapshot, context) {
  const ids = new Set();
  for (const node of snapshot?.graph?.nodes ?? []) {
    const { name, role } = nodeConcepts(node, context?.roles);
    if (name) ids.add(name);
    if (role) ids.add(role.id);
    for (const a of nodeAssets(node, context?.concepts)) ids.add(a);
  }
  return ids;
}

/**
 * A Trestle diagram's `data`: the snapshot, the files it lists (path → text,
 * read beside it by the caller), and the refs its node slots link through, in
 * the docs sites' refs.json shape but cut down to this snapshot. Review shows
 * every element, public or not. `context` is trestle-context.json, whose
 * concepts carry the title, kind and description a card shows.
 */
export function trestleData({ snapshot, files, context }) {
  const used = snapshotConcepts(snapshot, context);
  const refs = buildTrestleRefs({
    context: {
      ...context,
      concepts: Object.fromEntries(
        Object.entries(context?.concepts ?? {}).filter(([id]) => used.has(id)),
      ),
    },
    element: (id) => {
      const el = context?.concepts?.[id];
      return el
        ? { title: el.title ?? id, kind: el.kind, summary: elementSummary(el), public: true }
        : null;
    },
    href: (id) => `model:${id}`,
  });
  delete refs.format;
  delete refs.version;
  return { snapshot, files, refs };
}
