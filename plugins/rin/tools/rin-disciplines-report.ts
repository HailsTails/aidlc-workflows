type DisciplinesReportSection = {
  readonly name: string;
  readonly header: string;
  readonly lines: readonly string[];
};

type FailingSectionName =
  | "findings"
  | "stale"
  | "forfeited"
  | "unrecorded"
  | "misnamed"
  | "refused"
  | "unmeasured"
  | "projection-problems";

type FailingSection = DisciplinesReportSection & {
  readonly name: FailingSectionName;
};

type DisciplinesFinding = {
  readonly check: string;
  readonly mechanism: string;
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly snippet: string;
};

type ReplacedPackage = {
  readonly name: string;
  readonly migratingSection: number;
  readonly checkCommand: string;
};

const HONE_PACKAGE = "@hailstails/hone";

const PACKAGED_HONE_INSTALL = `node_modules/${HONE_PACKAGE}`;

const HONE_COMMAND_PATH: readonly string[] = ["src", "hone.js"];

const REPLACED_PACKAGES: readonly ReplacedPackage[] = [
  { name: "discipline-core", migratingSection: 10, checkCommand: "check-command.js" },
  { name: "honed", migratingSection: 11, checkCommand: "tool-command.js" },
];

const VENDORED_CORE_INSTALL = "tools/discipline-core";

const HONE_MIGRATING_URL = "https://github.com/HailsTails/hone/blob/v1.2.0/MIGRATING.md";

const CHECK_COMMAND_TEXT = "npm run --silent hone:check";

const PROJECT_COMMAND_TEXT = "npm run --silent hone:project";

const RECORD_DEBT_COMMAND_TEXT = "npm run --silent hone:record-debt";

const PRUNE_DEBT_COMMAND_TEXT = "npm run --silent hone:prune-debt";

const AUTHORISE_COMMAND_TEXT = "npm run --silent hone:authorise";

const SECTION_HEADER = /^([a-z]+(?:-[a-z]+)*) \(\d+\)$/;

const VERDICT_LINE_PREFIX = "verdict: ";

const FINDING_LINE = /^(\S+) (\S+) (.+?):(\d+):(\d+)(?: (.*))?$/;

const SECTION_REMEDIES: Readonly<Record<FailingSectionName, string>> = {
  findings:
    `change the code, or answer each finding with a record in hone-records/ written by \`${RECORD_DEBT_COMMAND_TEXT}\` or \`${AUTHORISE_COMMAND_TEXT}\`, never by hand.`,
  stale: `remove the records that answer nothing with \`${PRUNE_DEBT_COMMAND_TEXT}\`.`,
  forfeited: `the change touched a file whose debt it now owes, so make that file comply and run \`${PRUNE_DEBT_COMMAND_TEXT}\`.`,
  unrecorded:
    "remove the ignore, suppression, inline disable, config override or command-line option that weakens a selected check, or answer it with a record in hone-records/.",
  misnamed: "use the check names each line gives, in hone.config.json and hone-records/.",
  refused: "correct each record in hone-records/ as its line says.",
  unmeasured:
    "set constitution.baseRevision in harness.config.json, or project the engine it names with the project command and commit the projection.",
  "projection-problems": `run \`${PROJECT_COMMAND_TEXT}\` and commit the hone.<engine>.mjs files it writes.`,
};

const isFailingSection = (
  section: DisciplinesReportSection,
): section is FailingSection => Object.hasOwn(SECTION_REMEDIES, section.name);

const reportLinesOf = ({
  report,
}: {
  readonly report: string;
}): readonly string[] =>
  report
    .split(/\r?\n/)
    .filter((line) => line.length > 0 && !line.startsWith(VERDICT_LINE_PREFIX));

const disciplinesReportSectionsOf = ({
  report,
}: {
  readonly report: string;
}): readonly DisciplinesReportSection[] => {
  const lines = reportLinesOf({ report });
  const headerIndexes = lines.flatMap((line, lineIndex) =>
    SECTION_HEADER.test(line) ? [lineIndex] : [],
  );
  return headerIndexes.map((headerIndex, position) => {
    const header = lines[headerIndex] ?? "";
    return {
      name: SECTION_HEADER.exec(header)?.[1] ?? "",
      header,
      lines: lines.slice(headerIndex + 1, headerIndexes[position + 1] ?? lines.length),
    };
  });
};

const failingSectionsOf = ({
  report,
}: {
  readonly report: string;
}): readonly FailingSection[] =>
  disciplinesReportSectionsOf({ report }).filter(isFailingSection);

const remedyOf = ({ section }: { readonly section: FailingSection }): string =>
  `To fix ${section.name}: ${SECTION_REMEDIES[section.name]}`;

const findingOf = ({
  line,
}: {
  readonly line: string;
}): readonly DisciplinesFinding[] => {
  const matched = FINDING_LINE.exec(line);
  if (matched === null) {
    return [];
  }
  const [, check, mechanism, file, lineText, columnText, snippet] = matched;
  if (
    check === undefined ||
    mechanism === undefined ||
    file === undefined ||
    lineText === undefined ||
    columnText === undefined
  ) {
    return [];
  }
  return [
    {
      check,
      mechanism,
      file,
      line: Number(lineText),
      column: Number(columnText),
      snippet: snippet ?? "",
    },
  ];
};

const findingsOf = ({
  report,
}: {
  readonly report: string;
}): readonly DisciplinesFinding[] =>
  disciplinesReportSectionsOf({ report })
    .filter((section) => section.name === "findings")
    .flatMap((section) => section.lines.flatMap((line) => findingOf({ line })));

export type {
  DisciplinesFinding,
  DisciplinesReportSection,
  FailingSection,
  FailingSectionName,
  ReplacedPackage,
};
export {
  CHECK_COMMAND_TEXT,
  disciplinesReportSectionsOf,
  failingSectionsOf,
  findingsOf,
  HONE_COMMAND_PATH,
  HONE_MIGRATING_URL,
  HONE_PACKAGE,
  PACKAGED_HONE_INSTALL,
  remedyOf,
  REPLACED_PACKAGES,
  VENDORED_CORE_INSTALL,
};
