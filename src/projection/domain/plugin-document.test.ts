import { expect, test } from "bun:test";
import { bindPluginDocument, isPluginAgentDocument } from "./plugin-document.ts";

const commands = { ["INVOKE"]: "bun .kiro/tools/aidlc.ts", ["TOOL_PREFIX"]: "bun .kiro/tools/",
  ["TRUSTED_NAMESPACE"]: "aidlc" };

test("a plugin document names the host's folder, commands and renamed rules folder", () => {
  const text = "Read {{HARNESS_DIR}}/rules/team.md, then run {{INVOKE}} next and {{TOOL_PREFIX}}x.ts.";

  const bound = bindPluginDocument({ text, host: { directory: ".kiro", rulesFolder: "steering", commands },
    pluginTokens: {} });

  expect(bound).toBe("Read .kiro/steering/team.md, then run bun .kiro/tools/aidlc.ts next and bun .kiro/tools/x.ts.");
});

test("a plugin document keeps the tokens a plugin document does not bind", () => {
  const text = "Answer {{OPTION_LETTERS}} or use {{SKILL_INVOKE}}.";

  const bound = bindPluginDocument({ text, host: { directory: ".kiro", rulesFolder: null, commands },
    pluginTokens: {} });

  expect(bound).toBe(text);
});

test("a plugin's own tokens take the values the plugin declares", () => {
  const bound = bindPluginDocument({ text: "Ask {{OPERATOR}} to merge.",
    host: { directory: ".claude", rulesFolder: null, commands }, pluginTokens: { "{{OPERATOR}}": "the operator" } });

  expect(bound).toBe("Ask the operator to merge.");
});

test.each([
  { within: "agents/rin-x-agent.md", agent: true },
  { within: ".kiro/aidlc-plugins/aidlc-rin/agents/rin-x-agent.md", agent: true },
  { within: "contributions/agents/aidlc-quality-agent.md", agent: false },
  { within: "agents/notes.md", agent: false },
  { within: "stages/rin-x-agent.md", agent: false },
])("$within is an agent document: $agent", ({ within, agent }) => {
  expect(isPluginAgentDocument(within)).toBe(agent);
});
