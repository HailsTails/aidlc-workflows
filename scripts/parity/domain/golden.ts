import type { Finding } from "./outcome.ts";

export type GoldenManifest = Readonly<Record<string, string>>;

export type GoldenSet = Readonly<Record<string, GoldenManifest>>;

export type GoldenChange = "added" | "removed" | "changed";

export type GoldenDrift = {
  readonly group: string;
  readonly path: string;
  readonly change: GoldenChange;
};

const changeOf = (expected: string | undefined, actual: string | undefined): GoldenChange => {
  if (expected === undefined) {
    return "added";
  }
  return actual === undefined ? "removed" : "changed";
};

const manifestDrift = (request: {
  readonly group: string;
  readonly expected: GoldenManifest;
  readonly actual: GoldenManifest;
}): readonly GoldenDrift[] => {
  const paths = [...new Set([...Object.keys(request.expected), ...Object.keys(request.actual)])];
  return paths
    .filter((path) => request.expected[path] !== request.actual[path])
    .sort()
    .map((path) => ({
      group: request.group,
      path,
      change: changeOf(request.expected[path], request.actual[path]),
    }));
};

export const goldenDrift = (request: {
  readonly expected: GoldenSet;
  readonly actual: GoldenSet;
}): readonly GoldenDrift[] => {
  const groups = [...new Set([...Object.keys(request.expected), ...Object.keys(request.actual)])];
  return groups.sort().flatMap((group) =>
    manifestDrift({
      group,
      expected: request.expected[group] ?? {},
      actual: request.actual[group] ?? {},
    }),
  );
};

export const driftFinding = (drift: GoldenDrift): Finding => ({
  subject: `${drift.group} · ${drift.path}`,
  violation: `${drift.change} against the golden output`,
  fix:
    "Investigate the difference and correct the source until the output matches the pinned " +
    "output contract. A deliberate change is not a reason to update the goldens; " +
    "--record belongs to re-recording at a new upstream commit only.",
});

export const PLUGIN_MARKETPLACE_GROUP = "plugin-marketplaces";

export const goldenGroupOf = (request: {
  readonly path: string;
  readonly harnesses: readonly string[];
}): string | undefined => {
  const [root, first, second, third] = request.path.split("/");
  const isPluginTree = root === "dist" && first === "plugins";
  if (isPluginTree && second === RIN_PLUGIN) {
    return undefined;
  }
  const candidate = isPluginTree ? third : first;
  const isOutputRoot = root === "dist" || root === "dist-release";
  if (isOutputRoot && candidate !== undefined && request.harnesses.includes(candidate)) {
    return candidate;
  }
  return isPluginTree ? PLUGIN_MARKETPLACE_GROUP : undefined;
};

export const RIN_PLUGIN = "rin";

export const rinPluginGroupOf = (request: {
  readonly path: string;
  readonly harnesses: readonly string[];
}): string | undefined => {
  const [root, plugins, name, host] = request.path.split("/");
  const isOutputRoot = root === "dist" || root === "dist-release";
  const isRinPlugin = isOutputRoot && plugins === "plugins" && name === RIN_PLUGIN;
  return isRinPlugin && host !== undefined && request.harnesses.includes(host) ? host : undefined;
};
