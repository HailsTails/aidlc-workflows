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
  readonly engine: string;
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

const REPLACED_PACKAGES: readonly ReplacedPackage[] = [
  { name: "discipline-core", migratingSection: 10, checkCommand: "check-command.js" },
  { name: "honed", migratingSection: 11, checkCommand: "tool-command.js" },
];

const VENDORED_CORE_INSTALL = "tools/discipline-core";

const HONE_MIGRATING_URL = "https://github.com/HailsTails/hone/blob/v2.3.0/MIGRATING.md";

const CHECK_COMMAND_TEXT = "npm run --silent hone:check";

const PROJECT_COMMAND_TEXT = "npm run --silent hone:project";

const SECTION_HEADER = /^([a-z-]+) \(\d+\)$/;

const VERDICT_LINE_PREFIX = "verdict: ";

const FINDING_LINE = /^(\S+) (\S+) (.+?):(\d+):(\d+)(?: (.*?))?(?: symptom: .*)?$/;

const SECTION_REMEDIES: Readonly<Record<FailingSectionName, string>> = {
  findings: `change the code, or record the exception in hone-records/ with \`hone authorise\` and a whyChain written to ${PACKAGED_HONE_INSTALL}/docs/why-chain-contract.md.`,
  stale: "delete those records from hone-records/, or run `hone prune-debt` with a base revision, since they answer nothing.",
  forfeited: "the file holding debt was touched, so make the whole file comply and delete its debt record (CD-46).",
  unrecorded:
    "remove the ignore, suppression, inline disable, config override or command-line option that weakens a selected check, or record it in hone-records/.",
  misnamed: "write each inline disable's rule id as `hone/<symptom>#<check>`, the check's whole address.",
  refused: "correct the named records in hone-records/, as each line says.",
  unmeasured:
    "set constitution.baseRevision in harness.config.json, or project the engine it names with the project command and commit the projection.",
  "projection-problems": `run \`${PROJECT_COMMAND_TEXT}\` and commit hone.eslint.mjs and hone.eslint.d.mts.`,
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
  const [, check, engine, file, lineText, columnText, snippet] = matched;
  if (
    check === undefined ||
    engine === undefined ||
    file === undefined ||
    lineText === undefined ||
    columnText === undefined
  ) {
    return [];
  }
  return [
    {
      check,
      engine,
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
  HONE_MIGRATING_URL,
  HONE_PACKAGE,
  PACKAGED_HONE_INSTALL,
  remedyOf,
  REPLACED_PACKAGES,
  VENDORED_CORE_INSTALL,
};
