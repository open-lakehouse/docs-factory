import type { Concept } from "./ConceptRef";

export interface TrestleRefs {
  roles: Record<string, { concept: string; scope: "full" | "partial" }>;
  concepts: Record<string, Concept>;
}

/** A `trestle-diagram`'s `data` (content-core view-data.mjs `trestleData`). */
export interface TrestleData {
  snapshot: { title?: string; graph?: { nodes?: unknown[] } } & Record<string, unknown>;
  /** The files the snapshot lists, by their path beside it. */
  files?: Record<string, string>;
  refs?: TrestleRefs;
}
