// The coverage elements: `compatibility-grid`, `engine-coverage` and
// `engine-support`, each drawn from its `data` (content-core view-data.mjs).
import { parseProp } from "../json";
import {
  CompatGridView,
  EngineCoverageView,
  type EngineReport,
  EngineSupportView,
  type GroupReport,
} from "./view";

export { groupAnchor } from "./view";
export type { EngineReport, GroupReport };

interface CoverageProps {
  /** The report, as JSON or parsed. */
  data?: unknown;
  project?: string;
  table?: string;
  engine?: string;
}

function Missing({ what }: { what: string }) {
  return (
    <p className="cv-missing" data-cv="missing">
      {what} isn't available for this page.
    </p>
  );
}

export function CompatibilityGrid({ data, table }: CoverageProps) {
  const group = parseProp<GroupReport>(data);
  return group ? (
    <CompatGridView group={group} />
  ) : (
    <Missing what={`The compatibility grid ${table ?? ""}`.trim()} />
  );
}

export function EngineCoverage({ data, engine }: CoverageProps) {
  const report = parseProp<EngineReport>(data);
  return report ? (
    <EngineCoverageView report={report} />
  ) : (
    <Missing what={`The coverage of ${engine ?? "this engine"}`} />
  );
}

export function EngineSupport({ data }: CoverageProps) {
  const reports = parseProp<EngineReport[]>(data);
  return reports ? <EngineSupportView reports={reports} /> : <Missing what="Engine support" />;
}
