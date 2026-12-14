import { LikeC4View as ContentLikeC4View } from "@open-lakehouse/content-view";
import { useMemo } from "react";
import { likec4ViewDump } from "../content-core/view-data.mjs";
import { likec4model } from "../explain";

/**
 * `remark-likec4-views` turns a ```` ```likec4 <viewId> ```` block into this
 * component. It hands @open-lakehouse/content-view the view the review bundle
 * carries as `view`, cut from the LikeC4 Vite plugin's layouted model, so a
 * model edit shows up here live.
 */
export function LikeC4View({ viewId, alt }: { viewId: string; alt?: string }) {
  const view = useMemo(() => likec4ViewDump(likec4model.$data, viewId), [viewId]);
  return <ContentLikeC4View viewId={viewId} alt={alt} view={view} />;
}
