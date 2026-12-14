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
  "tools/vendored",
  "findings (2)",
  "loop-keyword#loop-statement walker src/loop.ts:3:2 let total = 0;",
  "explicit-any#any-keyword eslint src/any.ts:1:14 ",
  "answered (1)",
  "claimed-type#unlisted-cast-site walker src/cast.ts:4:1 x as Y answered by hone-records/debt/claimed-type.json records[0]",
  "projection-problems (1)",
  "hone.eslint.mjs out of date",
  "verdict: fail",
  "",
].join("\n");

describe("Hone report text", () => {
  test("splits the report into its named sections and drops the verdict line", () => {
    expect(disciplinesReportSectionsOf({ report: FAILING_REPORT }).map((section) => section.name)).toEqual([
      "excluded",
      "findings",
      "answered",
      "projection-problems",
    ]);
  });

  test("keeps only the sections that fail a run", () => {
    expect(failingSectionsOf({ report: FAILING_REPORT }).map((section) => section.name)).toEqual(["findings", "projection-problems"]);
  });

  test("keeps every section Hone 3 fails a run on, and none it only informs", () => {
    const report = [
      "findings (1)",
      "loop-keyword#loop-statement walker src/loop.ts:3:2 let total = 0;",
      "answered (1)",
      "claimed-type#unlisted-cast-site walker src/cast.ts:4:1 x as Y answered by hone-records/debt/claimed-type.json records[0]",
      "stale (1)",
      "hone-records/debt/loop-keyword.json records[2] answers nothing",
      "carried (1)",
      "src/old.ts loop-keyword#loop-statement: 2 findings",
      "forfeited (1)",
      "src/old.ts outside-import-past-a-boundary#import-or-require: 2 findings",
      "unrecorded (1)",
      "eslint.config.mjs disables explicit-any#any-keyword",
      "misnamed (1)",
      "hone.config.json checks: loop-keyword is not a check address",
      "not-run (1)",
      "oxlint is not installed",
      "refused (1)",
      "hone-records/debt/loop-keyword.json records[3] names no file",
      "unmeasured (1)",
      "eslint has no base revision",
      "projection-problems (1)",
      "hone.eslint.mjs out of date",
      "verdict: fail",
      "",
    ].join("\n");

    const names = failingSectionsOf({ report }).map((section) => section.name);

    expect(names).toEqual([
      "findings",
      "stale",
      "forfeited",
      "unrecorded",
      "misnamed",
      "refused",
      "unmeasured",
      "projection-problems",
    ]);
  });

  test("reads each finding line into its check, mechanism, file, position and snippet", () => {
    expect(findingsOf({ report: FAILING_REPORT })).toEqual([
      { check: "loop-keyword#loop-statement", mechanism: "walker", file: "src/loop.ts", line: 3, column: 2, snippet: "let total = 0;" },
      { check: "explicit-any#any-keyword", mechanism: "eslint", file: "src/any.ts", line: 1, column: 14, snippet: "" },
    ]);
  });

  test("names the remedy of a failing section", () => {
    const forfeited = { name: "forfeited", header: "forfeited (1)", lines: [] } as const;
    expect(remedyOf({ section: forfeited })).toBe(
      "To fix forfeited: the change touched a file whose debt it now owes, so make that file comply and run `npm run --silent hone:prune-debt`.",
    );
  });

  test("names the installed package's project script as the remedy for projection problems", () => {
    const projectionProblems: FailingSection = { name: "projection-problems", header: "projection-problems (1)", lines: [] };
    expect(remedyOf({ section: projectionProblems })).toBe(
      "To fix projection-problems: run `npm run --silent hone:project` and commit the hone.<engine>.mjs files it writes.",
    );
  });

  test("names the installed package's check script as the command to run the check", () => {
    expect(CHECK_COMMAND_TEXT).toBe("npm run --silent hone:check");
  });

  test("reads a CRLF report the same as an LF one", () => {
    expect(findingsOf({ report: FAILING_REPORT.replaceAll("\n", "\r\n") })).toHaveLength(2);
  });
});
