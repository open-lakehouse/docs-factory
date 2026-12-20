import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// The emitted docs sites keep their own copy of the coverage view, which takes
// resolved URLs; review hosts render this package's. Their styles stay one file.
test("the docs-shell copy of the coverage styles is the package's", () => {
  const read = (p: string) => readFileSync(resolve(import.meta.dir, p), "utf8");
  expect(read("../../../sites/docs-shell/src/components/engine-coverage.css")).toBe(
    read("../src/coverage/coverage.css"),
  );
});
