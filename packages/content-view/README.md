# @open-lakehouse/content-view

React renderers for docs-factory's custom content constructs: journeys,
compatibility grids, LikeC4 views, Trestle diagrams, and code blocks with their
snippet reference. They render from the
[review bundle](../../docs/decisions/ADR-0004-review-bundle-contract.md)'s hast
elements and their properties alone, with no access to the repository.
docs-factory's own review app (`site/`) passes them the same props, so each
construct has one renderer.

## Install

The package ships as a GitHub release tarball. Pin the release you want:

```json
{
  "dependencies": {
    "@open-lakehouse/content-view": "https://github.com/open-lakehouse/docs-factory/releases/download/content-view-v0.1.0/open-lakehouse-content-view-0.1.0.tgz",
    "monaco-editor": "0.54.0",
    "react": "^19",
    "react-dom": "^19"
  }
}
```

React, React DOM and `monaco-editor` are peer dependencies; everything else,
including the LikeC4 and Trestle renderers, is bundled. A host that has its own
Monaco should dedupe it, so code blocks colorize with that one instance:

```ts
// vite.config.ts
export default defineConfig({
  resolve: { dedupe: ["react", "react-dom", "monaco-editor"] },
});
```

Import the stylesheet once: `import "@open-lakehouse/content-view/styles.css"`.

## Render a page

```tsx
import { ContentView } from "@open-lakehouse/content-view";

<ContentView tree={page.hast} host={{ href: linkFor }} />;
```

A host that runs its own `toJsxRuntime`, to sanitize the tree or render
`directive` elements itself, spreads `components` into its map instead and wraps
the result in `<ContentViewHost value={…}>`.

| Element | Component | Renders from |
| --- | --- | --- |
| `journey`, `journey-step` | `Journey`, `JourneyStep` | children: each step's heading, then its body |
| `compatibility-grid`, `engine-coverage`, `engine-support` | `CompatibilityGrid`, `EngineCoverage`, `EngineSupport` | `data`: the report |
| `likec4-view` | `LikeC4View` | `viewId`, `alt`, `view`: the layouted model cut down to the view |
| `trestle-diagram` | `TrestleDiagram` | `alt`, `env`, `data`: the snapshot, its files and node refs |
| `code-block` | `CodeBlock` | `lang`, `meta`, the text child; a snippet adds `file`, `region`, `startLine`, `endLine` |

`data` and `view` are JSON strings in the bundle; a component also takes them
parsed. When one is missing or invalid, the construct shows its alt text rather
than failing the page.

## The host

`ContentViewHost` takes optional seams:

- `href(link)`: where a link in the data goes, or `null` for none. Links are
  `page:<area>/<project>/<bucket>/<slug>[#anchor]`, `script:<repo path>`,
  `model:<element id>`, or http(s) URLs. Without `href`, only http(s) links render.
- `colorMode`: `light` or `dark` for the diagrams. Defaults to the system preference.
- `monacoTheme`: a theme to set before colorizing. Leave it unset if the host
  themes Monaco itself, because setting a theme changes every editor on the page.
- `useCodeBlockReview(source)`: a hook that returns per-line state (a class, a
  click handler), a row to insert under a line, and whether to keep a
  collapsible block open. It must be the same function for the host's lifetime.

A code block's `<pre>` carries `data-src-path`, `data-src-region` and
`data-src-start`, each line is a `<span class="line">`, and lines are separated
by `\n` text nodes, so a selection's text offset maps to its source line.

## Develop

```bash
bun install
bun run typecheck
bun test        # renders real review-bundle pages from test/fixtures
bun run build   # dist/: index.js, lazy canvas chunks, styles.css, .d.ts
```

To refresh the fixtures, emit a bundle from a clean checkout and copy the pages
from it. `SOURCE.json` records the commit:

```bash
just emit review --out /tmp/bundle
bun scripts/refresh-fixtures.mjs /tmp/bundle
```

## Release

Bump `version` in `package.json` and add its section to `CHANGELOG.md`. When
that merges to `main`, `.github/workflows/content-view-release.yml` tests,
builds and packs the package, attests the tarball, and creates the release
`content-view-v<version>` with the tarball and its SHA-256.
