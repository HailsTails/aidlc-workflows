import type { GoldenChange, GoldenDrift, GoldenManifest, GoldenSet } from "./golden.ts";
import type { Finding } from "./outcome.ts";

export type GoldenRelocation = {
  readonly reason: string;
  readonly groups: readonly string[];
  readonly emitted: string;
  readonly recorded: string;
};

export type ExplainedDifference = {
  readonly reason: string;
  readonly groups?: readonly string[];
  readonly changes: readonly GoldenChange[];
  readonly within: readonly string[];
};

export type UpstreamDifferences = {
  readonly relocations: readonly GoldenRelocation[];
  readonly explained: readonly ExplainedDifference[];
};

export type ExplainedDrift = {
  readonly unexplained: readonly GoldenDrift[];
  readonly explained: number;
  readonly unused: readonly string[];
};

const withinGroup = (request: { readonly group: string; readonly path: string }): { readonly root: string;
  readonly within: string } | undefined => {
  const segments = request.path.split("/");
  const at = segments.indexOf(request.group);
  return at < 0 ? undefined : { root: segments.slice(0, at + 1).join("/"), within: segments.slice(at + 1).join("/") };
};

const relocatedPath = (request: { readonly group: string; readonly path: string;
  readonly relocation: GoldenRelocation }): string | undefined => {
  const located = withinGroup(request);
  if (located === undefined || !request.relocation.groups.includes(request.group)) return undefined;
  if (!located.within.startsWith(request.relocation.emitted)) return undefined;
  return `${located.root}/${request.relocation.recorded}${located.within.slice(request.relocation.emitted.length)}`;
};

const relocateManifest = (request: { readonly group: string; readonly manifest: GoldenManifest;
  readonly relocations: readonly GoldenRelocation[] }): { readonly manifest: GoldenManifest;
  readonly used: ReadonlySet<GoldenRelocation> } => {
  const used = new Set<GoldenRelocation>();
  const entries = Object.entries(request.manifest).map(([path, digest]) => {
    const relocation = request.relocations.find((candidate) =>
      relocatedPath({ group: request.group, path, relocation: candidate }) !== undefined);
    if (relocation === undefined) return [path, digest] as const;
    used.add(relocation);
    return [relocatedPath({ group: request.group, path, relocation }) ?? path, digest] as const;
  });
  return { manifest: Object.fromEntries(entries), used };
};

export const relocateGoldens = (request: { readonly actual: GoldenSet;
  readonly relocations: readonly GoldenRelocation[] }): { readonly actual: GoldenSet;
  readonly unused: readonly string[] } => {
  const relocated = Object.entries(request.actual).map(([group, manifest]) =>
    ({ group, ...relocateManifest({ group, manifest, relocations: request.relocations }) }));
  const used = new Set(relocated.flatMap(({ used: applied }) => [...applied]));
  return { actual: Object.fromEntries(relocated.map(({ group, manifest }) => [group, manifest])),
    unused: request.relocations.filter((relocation) => !used.has(relocation)).map(({ reason }) => reason) };
};

const explains = (difference: ExplainedDifference, drift: GoldenDrift): boolean => {
  const located = withinGroup(drift);
  return located !== undefined && difference.changes.includes(drift.change)
    && (difference.groups?.includes(drift.group) ?? true)
    && difference.within.some((pattern) => new Bun.Glob(pattern).match(located.within));
};

export const explainDrift = (request: { readonly drift: readonly GoldenDrift[];
  readonly explained: readonly ExplainedDifference[] }): ExplainedDrift => {
  const matched = request.drift.map((drift) => ({ drift,
    by: request.explained.find((difference) => explains(difference, drift)) }));
  const used = new Set(matched.flatMap(({ by }) => by === undefined ? [] : [by]));
  return { unexplained: matched.flatMap(({ drift, by }) => by === undefined ? [drift] : []),
    explained: matched.length - matched.filter(({ by }) => by === undefined).length,
    unused: request.explained.filter((difference) => !used.has(difference)).map(({ reason }) => reason) };
};

export const unusedDifferenceFinding = (reason: string): Finding => ({
  subject: `upstream difference · ${reason}`,
  violation: "explains no difference in this tree",
  fix: "Remove the entry from the ledger: the output now matches the pinned upstream there.",
});
