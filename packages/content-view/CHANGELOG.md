# Changelog

## [0.1.0] - 2026-12-04

### Added

- React renderers for the review bundle's custom elements (docs-factory
  ADR-0004): `journey` / `journey-step`, `compatibility-grid`,
  `engine-coverage`, `engine-support`, `likec4-view`, `trestle-diagram` and
  `code-block`, each drawn from the element's properties alone.
- `components`, keyed by element name, for a host's own `toJsxRuntime`, and
  `ContentView` to render a whole `page.json` tree.
- `ContentViewHost`: the host maps the data's `page:`, `script:` and `model:`
  links, sets the diagrams' color mode and Monaco's theme, and adds review
  state to code lines.
- Code blocks colorize with the host's Monaco, a peer dependency, one
  `<span class="line">` per line.
