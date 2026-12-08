export type PluginSourceKind = "runtime" | "test" | "test-fixture" | "unsupported";

const UNSUPPORTED_FOLDERS: ReadonlySet<string> = new Set(["tests", "__tests__", "fixtures"]);

export const classifyPluginSource = (within: string): PluginSourceKind => {
  const segments = within.split("/");
  if (segments.includes("test-fixtures")) return "test-fixture";
  if (segments.some((segment) => UNSUPPORTED_FOLDERS.has(segment))) return "unsupported";
  return /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(segments.at(-1) ?? "") ? "test" : "runtime";
};

export const isPluginRuntimeModule = (within: string): boolean =>
  classifyPluginSource(within) === "runtime" && /\.[cm]?[jt]s$/.test(within) && !/\.d\.[cm]?ts$/.test(within);
