// The interactive half of <LikeC4View>, loaded only on pages with a view.
import { createLikeC4Model } from "likec4/model";
import { LikeC4ModelProvider, LikeC4View } from "likec4/react";
import { useMemo } from "react";

// biome-ignore lint/suspicious/noExplicitAny: a LikeC4 dump, whose type LikeC4 doesn't export.
type Dump = any;

/**
 * The dump holds one view, so a node that navigates to another would open a
 * view the model doesn't have: drop those links.
 */
function withoutDanglingLinks(dump: Dump): Dump {
  const views = dump.views ?? {};
  return {
    ...dump,
    views: Object.fromEntries(
      Object.entries(views).map(([id, view]: [string, Dump]) => [
        id,
        {
          ...view,
          nodes: (view.nodes ?? []).map((node: Dump) =>
            node.navigateTo && !views[node.navigateTo] ? { ...node, navigateTo: null } : node,
          ),
        },
      ]),
    ),
  };
}

export default function LikeC4Canvas({
  dump,
  viewId,
  colorMode,
}: {
  dump: Dump;
  viewId: string;
  colorMode: "light" | "dark";
}) {
  const model = useMemo(() => createLikeC4Model(withoutDanglingLinks(dump)), [dump]);
  // An aspect-fit, non-pannable preview: clicking it opens LikeC4's own browser
  // overlay for panning, zooming and search.
  return (
    <LikeC4ModelProvider likec4model={model}>
      <LikeC4View
        viewId={viewId}
        colorScheme={colorMode}
        controls
        enableDynamicViewWalkthrough
        enableElementDetails
        keepAspectRatio
        fitViewPadding="16px"
        style={{ width: "100%" }}
      />
    </LikeC4ModelProvider>
  );
}
