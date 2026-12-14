import { afterEach, describe, expect, test } from "vitest";
import { createHermeticGitRepository, type HermeticGitRepository } from "./hermetic-git/index.ts";
import { type DisciplinesCheckOutcome, runDisciplinesCheck } from "./rin-disciplines-check.ts";
import { defaultReviewProcessPort } from "./rin-gates/review-process-port.ts";
import { defaultPathOperations } from "./rin-harness-path-operations.ts";
import { defaultFileKindPort, defaultFileTextPort, defaultSidecarFileReader } from "./rin-harness-sidecar-file-reader.ts";

const CHECK_TIMEOUT_MILLISECONDS = 100_000;

const TEST_TIMEOUT_MILLISECONDS = 150_000;

const pathOperations = defaultPathOperations();

const files = defaultFileTextPort();

const fileKinds = defaultFileKindPort();

const reader = defaultSidecarFileReader();

const insideRepository = ({
  repository,
  segments,
}: {
  readonly repository: HermeticGitRepository;
  readonly segments: readonly string[];
}): string => pathOperations.join({ segments: [repository.path, ...segments] });

const installedPackage = ({ name }: { readonly name: string }): string =>
  pathOperations.resolve({ segments: [import.meta.dirname, "..", "..", "..", "node_modules", ...name.split("/")] });

const LOOP_SELECTED = `${JSON.stringify({ version: 2, ruleSets: {}, checks: { "loop-keyword#loop-statement": "walker" } }, null, 2)}\n`;

const LOOPING_TOTAL = "export const total = (values: readonly number[]): number => {\n  let sum = 0;\n  for (const value of values) {\n    sum += value;\n  }\n  return sum;\n};\n";

const COMPLIANT_TOTAL = "export const total = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0);\n";

const VENDORED_PASSING_CHECK = 'process.stdout.write("verdict: pass\\n");\n';

type ReplacedPackageFixture = {
  readonly name: string;
  readonly checkCommand: string;
  readonly migratingSection: number;
};

const REPLACED_PACKAGE_FIXTURES: readonly ReplacedPackageFixture[] = [
  { name: "discipline-core", checkCommand: "check-command.js", migratingSection: 10 },
  { name: "honed", checkCommand: "tool-command.js", migratingSection: 11 },
];

const created: HermeticGitRepository[] = [];

const consumerWith = ({ totalSource }: { readonly totalSource: string }): HermeticGitRepository => {
  const repository = createHermeticGitRepository({ namePrefix: "rin-hone-consumer-" });
  created.push(repository);
  repository.writeFile({ relativePath: ".gitignore", body: "node_modules/\ntools/\n" });
  repository.writeFile({ relativePath: "hone.config.json", body: LOOP_SELECTED });
  files.mkdir(insideRepository({ repository, segments: ["src"] }));
  repository.writeFile({ relativePath: "src/total.ts", body: totalSource });
  repository.commitAll({ message: "consumer" });
  return repository;
};

const copyTree = ({ from, to }: { readonly from: string; readonly to: string }): void => {
  files.mkdir(to, { recursive: true });
  (reader.listDirectory(from) ?? []).forEach((name) => {
    const source = pathOperations.join({ segments: [from, name] });
    const destination = pathOperations.join({ segments: [to, name] });
    if (fileKinds.isDirectory(source)) {
      copyTree({ from: source, to: destination });
      return;
    }
    files.write(destination, files.read(source));
  });
};

const installPackage = ({ repository, name }: { readonly repository: HermeticGitRepository; readonly name: string }): void => {
  copyTree({ from: installedPackage({ name }), to: insideRepository({ repository, segments: ["node_modules", ...name.split("/")] }) });
};

const HONE_RUNTIME_PACKAGES = ["@hailstails/hone", "jsonc-parser", "zod", "typescript"] as const;

const installHone = ({ repository }: { readonly repository: HermeticGitRepository }): void => {
  HONE_RUNTIME_PACKAGES.forEach((name) => {
    installPackage({ repository, name });
  });
};

const writeVendoredCopy = ({ repository }: { readonly repository: HermeticGitRepository }): void => {
  files.mkdir(insideRepository({ repository, segments: ["tools", "discipline-core", "core", "check"] }), { recursive: true });
  repository.writeFile({ relativePath: "tools/discipline-core/core/check/check-command.ts", body: VENDORED_PASSING_CHECK });
};

const writeReplacedPackage = ({
  repository,
  replaced,
}: {
  readonly repository: HermeticGitRepository;
  readonly replaced: ReplacedPackageFixture;
}): void => {
  files.mkdir(insideRepository({ repository, segments: ["node_modules", replaced.name, "core", "check"] }), { recursive: true });
  repository.writeFile({
    relativePath: `node_modules/${replaced.name}/core/check/${replaced.checkCommand}`,
    body: VENDORED_PASSING_CHECK,
  });
};

const checkedOutcome = ({ repository }: { readonly repository: HermeticGitRepository }): DisciplinesCheckOutcome =>
  runDisciplinesCheck({
    request: { checkoutRoot: repository.path, baseRevision: "HEAD" },
    ports: {
      runSync: defaultReviewProcessPort().runSync,
      pathOperations,
      fileKind: defaultFileKindPort(),
      timeoutMilliseconds: CHECK_TIMEOUT_MILLISECONDS,
    },
  });

afterEach(() => {
  created.splice(0).forEach((repository) => {
    repository.dispose();
  });
});

describe("rin's disciplines check against the installed @hailstails/hone release package (CD-47: the pinned package's real verdict is the assertion's subject, so the check runs it with node over a hermetic temporary git repository and removes it afterwards)", () => {
  test(
    "runs hone check from node_modules/@hailstails/hone and carries its failing report",
    () => {
      const repository = consumerWith({ totalSource: LOOPING_TOTAL });
      installHone({ repository });

      expect(checkedOutcome({ repository })).toEqual({
        kind: "failed",
        report: expect.stringMatching(/^findings \(1\)\nloop-keyword#loop-statement walker src\/total\.ts:3:0 for \(const value of values\) \{ [\s\S]*\nverdict: fail\n$/),
      });
    },
    TEST_TIMEOUT_MILLISECONDS,
  );

  test(
    "passes once the code complies",
    () => {
      const repository = consumerWith({ totalSource: COMPLIANT_TOTAL });
      installHone({ repository });

      expect(checkedOutcome({ repository })).toEqual({ kind: "passed" });
    },
    TEST_TIMEOUT_MILLISECONDS,
  );

  test(
    "prefers the @hailstails/hone package to a vendored copy beside it",
    () => {
      const repository = consumerWith({ totalSource: LOOPING_TOTAL });
      installHone({ repository });
      writeVendoredCopy({ repository });

      expect(checkedOutcome({ repository })).toMatchObject({ kind: "failed" });
    },
    TEST_TIMEOUT_MILLISECONDS,
  );

  test(
    "runs a vendored copy when no package is installed, and never counts its pass",
    () => {
      const repository = consumerWith({ totalSource: COMPLIANT_TOTAL });
      writeVendoredCopy({ repository });

      expect(checkedOutcome({ repository })).toMatchObject({
        kind: "unverified",
        reason: expect.stringContaining("passed, but a vendored copy is not a verified install: install the @hailstails/hone package"),
      });
    },
    TEST_TIMEOUT_MILLISECONDS,
  );

  test.each(REPLACED_PACKAGE_FIXTURES)(
    "names the move to @hailstails/hone when only the old $name package is installed",
    (replaced) => {
      const repository = consumerWith({ totalSource: COMPLIANT_TOTAL });
      writeReplacedPackage({ repository, replaced });

      expect(checkedOutcome({ repository })).toMatchObject({
        kind: "unverified",
        reason: expect.stringContaining(
          `is ${replaced.name}, an old name of Hone, which rin no longer runs: install the @hailstails/hone package in its place as Hone's MIGRATING.md section ${String(replaced.migratingSection)} says`,
        ),
      });
    },
    TEST_TIMEOUT_MILLISECONDS,
  );
});
