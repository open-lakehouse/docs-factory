// The bundle's custom elements, by name, and a renderer for a whole page tree.
import type { Root } from "hast";
import { type Components, toJsxRuntime } from "hast-util-to-jsx-runtime";
import { type ComponentType, type ReactNode, useMemo } from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import { CodeBlock } from "./code/CodeBlock";
import { CompatibilityGrid, EngineCoverage, EngineSupport } from "./coverage";
import { ContentViewHost, type ContentViewHostValue } from "./host";
import { Journey, JourneyStep } from "./journey";
import { LikeC4View } from "./likec4";
import { TrestleDiagram } from "./trestle";

// biome-ignore lint/suspicious/noExplicitAny: element props are whatever the bundle carries.
type AnyComponent = ComponentType<any>;

/**
 * One component per custom element of the review bundle (docs-factory ADR-0004),
 * for a host that runs its own `toJsxRuntime`. `directive` isn't here: callouts
 * and other `:::` constructs are the host's.
 */
export const components: Record<string, AnyComponent> = {
  "code-block": CodeBlock,
  journey: Journey,
  "journey-step": JourneyStep,
  "compatibility-grid": CompatibilityGrid,
  "engine-coverage": EngineCoverage,
  "engine-support": EngineSupport,
  "likec4-view": LikeC4View,
  "trestle-diagram": TrestleDiagram,
};

/** A `page.json`'s `hast` rendered with the package's components. */
export function ContentView({
  tree,
  components: overrides,
  host = {},
}: {
  tree: Root;
  /** Extra or replacement components by element name, such as `directive`. */
  components?: Record<string, AnyComponent>;
  host?: ContentViewHostValue;
}): ReactNode {
  const rendered = useMemo(
    () =>
      toJsxRuntime(tree, {
        Fragment,
        jsx,
        jsxs,
        components: { ...components, ...overrides } as Partial<Components>,
        ignoreInvalidStyle: true,
      }),
    [tree, overrides],
  );
  return <ContentViewHost value={host}>{rendered}</ContentViewHost>;
}
