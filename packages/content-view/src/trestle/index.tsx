// `trestle-diagram`: an environment diagram drawn from its `data`.
import { lazy } from "react";
import { Canvas } from "../client-only";
import { useColorMode } from "../host";
import { parseProp } from "../json";
import type { TrestleData } from "./types";

// React Flow + ELK are ~2 MB; only pages with a diagram pay for them.
const TrestleCanvas = lazy(() => import("./Canvas"));

export type { TrestleData, TrestleRefs } from "./types";

export function TrestleDiagram({
  alt,
  env,
  data,
}: {
  alt?: string;
  env?: string | null;
  /** The snapshot, its files and refs, as JSON or parsed. */
  data?: unknown;
}) {
  const colorMode = useColorMode();
  const parsed = parseProp<TrestleData>(data);
  const label = alt || parsed?.snapshot?.title || env || "Environment diagram";
  const fallback = <p className="trestle-frame-placeholder cv-diagram-fallback">{label}</p>;
  return (
    <figure
      className="trestle-frame cv-trestle"
      aria-label={label}
      data-env={env ?? undefined}
      data-cv={parsed?.snapshot ? "trestle" : "missing"}
    >
      {parsed?.snapshot ? (
        <Canvas
          component={TrestleCanvas}
          props={{ data: parsed, colorMode, label: alt || undefined }}
          fallback={fallback}
        />
      ) : (
        fallback
      )}
    </figure>
  );
}
