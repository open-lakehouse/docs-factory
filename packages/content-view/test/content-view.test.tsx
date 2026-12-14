// Every custom element of real review-bundle pages (test/fixtures, copied from
// a bundle by scripts/refresh-fixtures.mjs) renders its component, drawn from
// the element's own properties. The canvases (LikeC4, Trestle, Monaco) start
// in the browser, so this checks what they're given, not what they draw.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Element, Nodes, Root } from "hast";
import { prerender } from "react-dom/static";
// @ts-expect-error: content-core is untyped JavaScript.
import { engineSupportData } from "../../../site/src/content-core/view-data.mjs";
import { ContentView, type ContentViewHostValue, components } from "../src";

const FIXTURES = join(import.meta.dir, "fixtures");
const SOURCE = JSON.parse(readFileSync(join(FIXTURES, "SOURCE.json"), "utf8")) as {
  schema_version: number;
  pages: { page: string; fixture: string }[];
};

interface Page {
  schema_version: number;
  slug: string;
  hast: Root;
}

const pages: Page[] = SOURCE.pages.map(({ fixture }) =>
  JSON.parse(readFileSync(join(FIXTURES, fixture), "utf8")),
);

function elements(node: Nodes, name?: string, acc: Element[] = []): Element[] {
  if (node.type === "element" && (!name || node.tagName === name)) acc.push(node);
  if ("children" in node) for (const child of node.children) elements(child, name, acc);
  return acc;
}

const all = (name: string) => pages.flatMap((p) => elements(p.hast, name));
const count = (html: string, needle: string) => html.split(needle).length - 1;
const textOf = (el: Element) => el.children.map((c) => (c.type === "text" ? c.value : "")).join("");

async function render(tree: Root, host?: ContentViewHostValue): Promise<string> {
  const { prelude } = await prerender(<ContentView tree={tree} host={host} />);
  return new Response(prelude).text();
}

const rendered = await Promise.all(pages.map((p) => render(p.hast)));
const html = rendered.join("\n");

test("the fixtures are bundle pages of the schema version the package reads", () => {
  expect(SOURCE.schema_version).toBe(1);
  for (const p of pages) expect(p.schema_version).toBe(1);
});

test("together the fixtures hold every construct the package renders", () => {
  for (const name of Object.keys(components)) {
    if (name === "engine-coverage" || name === "engine-support") continue;
    expect({ name, n: all(name).length > 0 }).toEqual({ name, n: true });
  }
  expect(all("code-block").some((el) => el.properties.file)).toBe(true);
});

test("every custom element is one the package renders, or a host directive", () => {
  const custom = new Set(
    pages.flatMap((p) => elements(p.hast).map((e) => e.tagName)).filter((n) => n.includes("-")),
  );
  for (const name of custom) expect(Object.keys(components)).toContain(name);
});

describe("journeys", () => {
  test("render each step as a numbered timeline entry under its heading", () => {
    const steps = all("journey-step");
    expect(count(html, 'class="jr cv-journey"')).toBe(all("journey").length);
    expect(count(html, 'class="jr-step cv-journey-step"')).toBe(steps.length);
    for (const step of steps) {
      const heading = step.children.find((c): c is Element => c.type === "element");
      expect(heading?.tagName).toMatch(/^h[2-6]$/);
      expect(html).toContain(`id="${heading?.properties.id}" class="jr-title"`);
    }
  });
});

describe("code blocks", () => {
  const blocks = all("code-block");

  test("render one block per element, one line span per line", () => {
    expect(count(html, 'data-cv="code-block"')).toBe(blocks.length);
    const lines = blocks.reduce((n, el) => n + textOf(el).split("\n").length, 0);
    expect(count(html, '<span class="line">')).toBe(lines);
  });

  test("a snippet keeps its source reference for the review layer", () => {
    const snippets = blocks.filter((el) => el.properties.file);
    for (const el of snippets) {
      const { file, startLine, endLine } = el.properties;
      expect(textOf(el).split("\n")).toHaveLength(Number(endLine) - Number(startLine) + 1);
      expect(html).toContain(`data-src-path="${file}"`);
      expect(html).toContain(`data-src-start="${startLine}"`);
    }
    // The header names the snippet's file.
    const first = snippets[0]?.properties.file as string;
    expect(html).toContain(`<span class="cb-file">${first.split("/").pop()}</span>`);
  });
});

describe("compatibility grids", () => {
  test("render their report's journeys and cells", () => {
    const grids = all("compatibility-grid");
    let rows = 0;
    let cells = 0;
    for (const el of grids) {
      const report = JSON.parse(el.properties.data as string);
      rows += report.journeys.length;
      cells += report.journeys.length * report.columns.length;
    }
    expect(rows).toBeGreaterThan(0);
    expect(count(html, 'class="cov cov-grid"')).toBe(grids.length);
    expect(count(html, 'class="cov-row"')).toBe(rows);
    expect(count(html, 'class="cov-cell cov-')).toBe(cells);
  });
});

describe("diagrams", () => {
  test("a LikeC4 view gets its view from the element", () => {
    const views = all("likec4-view");
    expect(count(html, 'data-cv="likec4"')).toBe(views.length);
    for (const el of views) {
      expect(html).toContain(`data-view-id="${el.properties.viewId}"`);
      const dump = JSON.parse(el.properties.view as string);
      expect(Object.keys(dump.views)).toEqual([String(el.properties.viewId)]);
    }
  });

  test("a Trestle diagram gets its snapshot and files from the element", () => {
    const diagrams = all("trestle-diagram");
    expect(count(html, 'data-cv="trestle"')).toBe(diagrams.length);
    for (const el of diagrams) {
      const data = JSON.parse(el.properties.data as string);
      expect(data.snapshot.graph.nodes.length).toBeGreaterThan(0);
      for (const path of data.snapshot.files ?? []) expect(Object.keys(data.files)).toContain(path);
    }
  });

  test("nothing fell back for missing data", () => {
    expect(html).not.toContain('data-cv="missing"');
  });
});

describe("links", () => {
  // The engine hub links each engine's page without a click. Its report comes
  // from the repository's compatibility.json through the same content-core
  // code the emitter uses.
  const matrix = JSON.parse(
    readFileSync(join(import.meta.dir, "../../../content/unitycatalog/compatibility.json"), "utf8"),
  );
  const hub: Root = {
    type: "root",
    children: [
      {
        type: "element",
        tagName: "engine-support",
        properties: { project: "unitycatalog", data: JSON.stringify(engineSupportData(matrix)) },
        children: [],
      },
    ],
  };

  test("host-neutral links render only through the host", async () => {
    const plain = await render(hub);
    expect(plain).toContain('class="cov cov-hub"');
    expect(plain).not.toContain("<a ");
    const routed = await render(hub, {
      href: (link) => (link.startsWith("page:") ? `/review/${link.slice(5)}` : null),
    });
    expect(routed).toContain('href="/review/docs/unitycatalog/reference/engine-support#');
    expect(routed).not.toContain("page:");
  });

  test("an element whose data is invalid falls back instead of failing the page", async () => {
    const tree: Root = {
      type: "root",
      children: [
        {
          type: "element",
          tagName: "trestle-diagram",
          properties: { alt: "An environment", data: "{not json" },
          children: [],
        },
        {
          type: "element",
          tagName: "likec4-view",
          properties: { viewId: "gone", alt: "A view" },
          children: [],
        },
      ],
    };
    const out = await render(tree);
    expect(count(out, 'data-cv="missing"')).toBe(2);
    expect(out).toContain("An environment");
    expect(out).toContain("A view");
  });
});
