import { driftFinding, goldenDrift, type GoldenSet } from "../domain/golden.ts";
import type { Finding } from "../domain/outcome.ts";
import { explainDrift, relocateGoldens, unusedDifferenceFinding, type UpstreamDifferences }
  from "../domain/upstream-differences.ts";
import type { GoldenSource, GoldenStore } from "./ports.ts";

export type GoldensDependencies = {
  readonly source: GoldenSource;
  readonly store: GoldenStore;
  readonly differences?: UpstreamDifferences;
};

export type GoldensReport = {
  readonly findings: readonly Finding[];
  readonly note: string;
};

const groupCounts = (set: GoldenSet): string =>
  Object.entries(set)
    .map(([group, manifest]) => `${group} ${Object.keys(manifest).length}`)
    .join(", ");

export const goldensCheck = (dependencies: GoldensDependencies): GoldensReport => {
  const expected = dependencies.store.read();
  const hasBaselineFiles = Object.values(expected).some((manifest) => Object.keys(manifest).length > 0);
  if (!hasBaselineFiles) {
    return {
      findings: [{
        subject: "baseline goldens",
        violation: "no baseline files are recorded",
        fix: "Supply non-empty goldens recorded from the independent pinned baseline before checking candidate output.",
      }],
      note: "baseline unavailable",
    };
  }
  const measured = dependencies.source.measure();
  const differences = dependencies.differences ?? { relocations: [], explained: [] };
  const relocated = relocateGoldens({ actual: measured, relocations: differences.relocations });
  const drift = explainDrift({ drift: goldenDrift({ expected, actual: relocated.actual }),
    explained: differences.explained });
  const findings = [...drift.unexplained.map(driftFinding),
    ...[...relocated.unused, ...drift.unused].map(unusedDifferenceFinding)];
  const explained = drift.explained > 0 ? ` · ${drift.explained} explained upstream differences` : "";
  return { findings, note: `files per harness: ${groupCounts(measured)}${explained}` };
};

export const updateGoldens = (dependencies: GoldensDependencies): void => {
  dependencies.store.write(dependencies.source.measure());
};
