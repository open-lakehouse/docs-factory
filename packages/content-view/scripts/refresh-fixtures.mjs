// Copy the fixture pages from a review bundle into test/fixtures/, checking each
// against the bundle's manifest, and record the commit they came from.
//
//   just emit review --out /abs/bundle    # from a clean checkout of a committed SHA
//   bun scripts/refresh-fixtures.mjs /abs/bundle
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Together these hold every construct: a journey, a Trestle diagram and snippet
// code blocks; a LikeC4 view and a compatibility grid.
const PAGES = [
  "pages/blogs/unity-catalog-storage/page.json",
  "pages/docs/unitycatalog/explanation/external-and-managed-tables/page.json",
];

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "test", "fixtures");

const fixtureName = (page) => `${page.split("/").slice(1, -1).join("--")}.page.json`;

const bundle = process.argv[2];
if (!bundle) throw new Error("usage: bun scripts/refresh-fixtures.mjs <bundle dir>");
const root = resolve(bundle);
const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
const listed = new Map(manifest.files.map((f) => [f.path, f]));

for (const page of PAGES) {
  const entry = listed.get(page);
  if (!entry) throw new Error(`${page} isn't in the bundle's manifest`);
  const data = readFileSync(join(root, page));
  if (createHash("sha256").update(data).digest("hex") !== entry.sha256) {
    throw new Error(`${page} doesn't match its manifest hash`);
  }
  writeFileSync(join(out, fixtureName(page)), data);
}
writeFileSync(
  join(out, "SOURCE.json"),
  `${JSON.stringify(
    {
      schema_version: manifest.schema_version,
      git_sha: manifest.git_sha,
      pages: PAGES.map((p) => ({ page: p, fixture: fixtureName(p) })),
    },
    null,
    2,
  )}\n`,
);
console.log(`${PAGES.length} fixtures from ${manifest.git_sha}`);
