// `likec4-view`: a LikeC4 view drawn from its `view`, the layouted model cut down
// to that view (content-core view-data.mjs `likec4ViewDump`).
import { lazy } from "react";
import { Canvas } from "../client-only";
import { useColorMode } from "../host";
import { parseProp } from "../json";

const LikeC4Canvas = lazy(() => import("./Canvas"));

interface ViewDump {
  views?: Record<string, { title?: string | null }>;
}

export function LikeC4View({
  viewId,
  alt,
  view,
}: {
  viewId: string;
  alt?: string;
  /** The cut-down dump, as JSON or parsed. */
  view?: unknown;
}) {
  const colorMode = useColorMode();
  const dump = parseProp<ViewDump>(view);
  const drawable = Boolean(dump?.views?.[viewId]);
  const label = alt || dump?.views?.[viewId]?.title || viewId;
  const fallback = <p className="cv-diagram-fallback">{alt || label}</p>;
  return (
    <figure
      className="diagram-frame diagram-frame-fit cv-likec4"
      aria-label={label}
      data-view-id={viewId}
      data-cv={drawable ? "likec4" : "missing"}
    >
      {drawable ? (
        <Canvas component={LikeC4Canvas} props={{ dump, viewId, colorMode }} fallback={fallback} />
      ) : (
        fallback
      )}
    </figure>
  );
}
