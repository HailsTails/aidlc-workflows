import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fileWorkspace } from "./adapters/file-workspace.ts";
import { goldenSource, goldenStore, type GoldenLayout } from "./adapters/golden-files.ts";
import { goldensCheck, updateGoldens } from "./application/goldens-check.ts";
import { rinPluginGroupOf } from "./domain/golden.ts";
import { RIN_UPSTREAM_DIFFERENCES } from "./rin-upstream-differences.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url)).replace(/[\\/]$/, "");

const HOSTS = ["claude", "codex", "copilot", "cursor", "kiro", "kiro-ide", "opencode"] as const;

const STORE = "tests/golden/rin-plugin";

const USAGE = [
  "usage: bun scripts/parity/rin-plugin-golden.ts (--record --from <producer-checkout> | --check)",
  "  --record  hash dist/plugins/rin and dist-release/plugins/rin in a built producer checkout",
  "            (the frozen fork pin) and write tests/golden/rin-plugin",
  "  --check   hash this tree's dist/plugins/rin and dist-release/plugins/rin and compare",
  "Build the trees first: bun scripts/package.ts",
].join("\n");

type Request =
  | { readonly mode: "record"; readonly producer: string }
  | { readonly mode: "check" };

const requestFrom = (argv: readonly string[]): Request | undefined => {
  const fromIndex = argv.indexOf("--from");
  const producer = fromIndex >= 0 ? argv[fromIndex + 1] : undefined;
  if (argv.includes("--record") && producer !== undefined) {
    return { mode: "record", producer: resolve(producer) };
  }
  return argv.includes("--check") && fromIndex < 0 ? { mode: "check" } : undefined;
};

const layoutAt = (root: string): GoldenLayout => ({
  root,
  outputRoots: ["dist/plugins/rin", "dist-release/plugins/rin"],
  harnesses: () => HOSTS,
  groupOf: rinPluginGroupOf,
  storeDirectory: STORE,
});

const store = goldenStore({ layout: layoutAt(ROOT), workspace: fileWorkspace(ROOT) });

const run = (request: Request): number => {
  if (request.mode === "record") {
    updateGoldens({ source: goldenSource(layoutAt(request.producer)), store });
    process.stdout.write(`rin plugin goldens recorded in ${STORE} from ${request.producer}\n`);
    return 0;
  }
  const report = goldensCheck({ source: goldenSource(layoutAt(ROOT)), store,
    differences: RIN_UPSTREAM_DIFFERENCES });
  for (const finding of report.findings) {
    process.stderr.write(`- ${finding.subject}: ${finding.violation}\n`);
  }
  process.stdout.write(`rin plugin goldens · ${report.note} · ${report.findings.length} findings\n`);
  return report.findings.length === 0 ? 0 : 1;
};

const main = (): number => {
  const request = requestFrom(Bun.argv.slice(2));
  if (request === undefined) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  return run(request);
};

process.exitCode = main();
