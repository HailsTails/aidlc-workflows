import { describe, expect, test } from "vitest";
import {
  CHECK_COMMAND_TEXT,
  disciplinesReportSectionsOf,
  type FailingSection,
  failingSectionsOf,
  findingsOf,
  remedyOf,
} from "./rin-disciplines-report.ts";

const FAILING_REPORT = [
  "excluded (1)",
  "dist",
  "findings (2)",
  "loop-keyword#loop-statement walker src/loop.ts:3:2 let total = 0; symptom: loop-keyword (node_modules/@hailstails/hone/rules/typescript/symptoms.md#loop-keyword) may indicate: doer-or-orchestrator",
  "untyped-value#explicit-any eslint src/any.ts:1:14 ",
  "symptoms (1)",
  "loop-keyword: Loop keyword.",
  "answered (1)",
  "claimed-type#unlisted-cast-site walker src/cast.ts:4:1 x as Y held by debt",
  "projection-problems (1)",
  "hone.eslint.mjs out of date",
  "forfeited (1)",
  "outside-import-past-a-boundary#import-or-require walker debt src/old.ts",
  "verdict: fail",
  "",
].join("\n");

describe("Hone report text", () => {
  test("splits the report into its named sections and drops the verdict line", () => {
    expect(disciplinesReportSectionsOf({ report: FAILING_REPORT }).map((section) => section.name)).toEqual([
      "excluded",
      "findings",
      "symptoms",
      "answered",
      "projection-problems",
      "forfeited",
    ]);
  });

  test("keeps only the sections that fail a run", () => {
    expect(failingSectionsOf({ report: FAILING_REPORT }).map((section) => section.name)).toEqual(["findings", "projection-problems", "forfeited"]);
  });

  test("reads each finding line into its check, engine, file, position and snippet, leaving out the symptom it points at", () => {
    expect(findingsOf({ report: FAILING_REPORT })).toEqual([
      { check: "loop-keyword#loop-statement", engine: "walker", file: "src/loop.ts", line: 3, column: 2, snippet: "let total = 0;" },
      { check: "untyped-value#explicit-any", engine: "eslint", file: "src/any.ts", line: 1, column: 14, snippet: "" },
    ]);
  });

  test("names the remedy of a failing section", () => {
    const forfeited = { name: "forfeited", header: "forfeited (1)", lines: [] } as const;
    expect(remedyOf({ section: forfeited })).toBe(
      "To fix forfeited: the file holding debt was touched, so make the whole file comply and delete its debt record (CD-46).",
    );
  });

  test("names the installed package's project script as the remedy for projection problems", () => {
    const projectionProblems: FailingSection = { name: "projection-problems", header: "projection-problems (1)", lines: [] };
    expect(remedyOf({ section: projectionProblems })).toBe(
      "To fix projection-problems: run `npm run --silent hone:project` and commit hone.eslint.mjs and hone.eslint.d.mts.",
    );
  });

  test("names the installed package's check script as the command to run the check", () => {
    expect(CHECK_COMMAND_TEXT).toBe("npm run --silent hone:check");
  });

  test("reads a CRLF report the same as an LF one", () => {
    expect(findingsOf({ report: FAILING_REPORT.replaceAll("\n", "\r\n") })).toHaveLength(2);
  });
});
