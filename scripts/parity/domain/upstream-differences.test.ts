import { expect, test } from "bun:test";
import type { GoldenRelocation, ExplainedDifference } from "./upstream-differences.ts";
import { explainDrift, relocateGoldens } from "./upstream-differences.ts";

const nested: GoldenRelocation = { reason: "nested", groups: ["kiro"], emitted: ".kiro/nested/", recorded: "" };

test("a relocated group's files are measured at the path the golden recorded", () => {
  const actual = { kiro: { "dist/plugins/rin/kiro/.kiro/nested/agents/a.md": "x", "dist/plugins/rin/kiro/b.md": "y" } };

  const relocated = relocateGoldens({ actual, relocations: [nested] });

  expect(relocated).toEqual({ unused: [],
    actual: { kiro: { "dist/plugins/rin/kiro/agents/a.md": "x", "dist/plugins/rin/kiro/b.md": "y" } } });
});

test("a relocation leaves other groups in place and is reported when it moves nothing", () => {
  const actual = { claude: { "dist/plugins/rin/claude/.kiro/nested/a.md": "x" } };

  const relocated = relocateGoldens({ actual, relocations: [nested] });

  expect(relocated).toEqual({ actual, unused: ["nested"] });
});

test("drift inside an explained difference's paths, change and groups is explained and the rest stays", () => {
  const agents: ExplainedDifference = { reason: "agents", groups: ["claude"], changes: ["changed"], within: ["agents/*.md"] };
  const drift = [
    { group: "claude", path: "dist/plugins/rin/claude/agents/a.md", change: "changed" as const },
    { group: "claude", path: "dist/plugins/rin/claude/agents/b.md", change: "removed" as const },
    { group: "codex", path: "dist/plugins/rin/codex/agents/a.md", change: "changed" as const },
    { group: "claude", path: "dist/plugins/rin/claude/stages/agents/a.md", change: "changed" as const },
  ];

  const explained = explainDrift({ drift, explained: [agents] });

  expect(explained).toEqual({ explained: 1, unused: [], unexplained: drift.slice(1) });
});

test("an explained difference that matches no drift is reported as unused", () => {
  const hooks: ExplainedDifference = { reason: "hooks", changes: ["changed"], within: ["hooks/*"] };

  const explained = explainDrift({ drift: [], explained: [hooks] });

  expect(explained).toEqual({ explained: 0, unused: ["hooks"], unexplained: [] });
});
