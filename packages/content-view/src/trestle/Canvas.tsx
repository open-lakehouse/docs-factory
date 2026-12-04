// The interactive half of <TrestleDiagram>, split out so the diagram package
// (React Flow + ELK) loads only on pages that have a diagram. Each node's name
// and role line links to the concept it stands for, and a chip counts the
// asset kinds it manages.
import {
  EnvironmentDiagram,
  type GraphNodeDto,
  type NodeSlots,
} from "@open-lakehouse/trestle-diagram";
import "@open-lakehouse/trestle-diagram/styles.css";
import { useMemo } from "react";
import { AssetsChip } from "./AssetsChip";
import { ConceptRef } from "./ConceptRef";
import type { TrestleData, TrestleRefs } from "./types";

function nodeSlots(refs: TrestleRefs): NodeSlots {
  return {
    name: (node: GraphNodeDto, fallback) => {
      const concept = node.model ? refs.concepts[node.model] : undefined;
      return concept ? <ConceptRef concept={concept}>{fallback}</ConceptRef> : undefined;
    },
    role: (node: GraphNodeDto, fallback) => {
      const mapped = node.role ? refs.roles[node.role] : undefined;
      const concept = mapped ? refs.concepts[mapped.concept] : undefined;
      if (!mapped || !concept) return undefined;
      const partial =
        mapped.scope === "partial"
          ? `${fallback} meets ${concept.title} together with another component.`
          : undefined;
      return (
        <ConceptRef concept={concept} note={partial}>
          {fallback}
        </ConceptRef>
      );
    },
    aside: (node: GraphNodeDto) => {
      const ids = node.model ? refs.concepts[node.model]?.assets : undefined;
      const assets = (ids ?? []).flatMap((id) => refs.concepts[id] ?? []);
      return assets.length ? <AssetsChip assets={assets} /> : undefined;
    },
  };
}

export default function TrestleCanvas({
  data,
  colorMode,
  label,
}: {
  data: TrestleData;
  colorMode: "light" | "dark";
  label?: string;
}) {
  const slots = useMemo(() => nodeSlots(data.refs ?? { roles: {}, concepts: {} }), [data.refs]);
  const readFile = useMemo(() => {
    const files = data.files ?? {};
    return (path: string) =>
      path in files
        ? Promise.resolve(files[path] as string)
        : Promise.reject(new Error(`${path} isn't in the diagram's files`));
  }, [data.files]);
  return (
    <EnvironmentDiagram
      snapshot={data.snapshot}
      label={label}
      colorMode={colorMode}
      slots={slots}
      readFile={readFile}
    />
  );
}
