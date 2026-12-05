import { expect, test } from "bun:test";
import { accepted, refused } from "../../kernel/result.ts";
import { createLegacyPluginAgentModels } from "./legacy-plugin-agent-models.ts";

const within = "agents/rin-x-agent.md";
const frontmatter = "---\nname: rin-x-agent\ndescription: >\n  Reviews things\n  carefully.\n";
const judgment = `${frontmatter}tier: judgment\ndisallowedTools: Task\n---\nBody\n`;

test("an agent without a tier is left as authored", () => {
  const text = `${frontmatter}model: opus\n---\nBody\n`;

  const placed = createLegacyPluginAgentModels().placeModel({ flavor: "claude", cap: null, within, text });

  expect(placed).toEqual(accepted({ text, tier: null }));
});

test("an agent's tier becomes the host's model line in place of the tier", () => {
  const placed = createLegacyPluginAgentModels().placeModel({ flavor: "claude", cap: null, within, text: judgment });

  expect(placed).toEqual(accepted({ tier: "judgment",
    text: `${frontmatter}model: inherit\ndisallowedTools: Task\n---\nBody\n` }));
});

test("the build's model cap lowers an agent's tier", () => {
  const placed = createLegacyPluginAgentModels().placeModel({ flavor: "claude", cap: "balanced", within, text: judgment });

  expect(placed).toEqual(accepted({ tier: "judgment",
    text: `${frontmatter}model: sonnet\neffort: medium\ndisallowedTools: Task\n---\nBody\n` }));
});

test("a Kiro agent loses its one disallowedTools: Task line", () => {
  const placed = createLegacyPluginAgentModels().placeModel({ flavor: "kiro", cap: null, within, text: judgment });

  expect(placed).toEqual(accepted({ tier: "judgment", text: `${frontmatter}---\nBody\n` }));
});

test("a Kiro agent with a tier and no disallowedTools: Task line is refused", () => {
  const text = `${frontmatter}tier: judgment\n---\nBody\n`;

  const placed = createLegacyPluginAgentModels().placeModel({ flavor: "kiro", cap: null, within, text });

  expect(placed).toEqual(refused(`${within}: kiro projection requires exactly one disallowedTools: Task line.`));
});

test("a tier outside the vocabulary is refused", () => {
  const text = `${frontmatter}tier: genius\n---\nBody\n`;

  const placed = createLegacyPluginAgentModels().placeModel({ flavor: "claude", cap: null, within, text });

  expect(placed).toEqual(refused(`${within}: invalid agent tier "genius".`));
});

test("an agent without frontmatter is refused", () => {
  const placed = createLegacyPluginAgentModels().placeModel({ flavor: "claude", cap: null, within, text: "Body\n" });

  expect(placed).toEqual(refused(`${within}: agent .md has no YAML frontmatter block.`));
});

test("a Codex agent is also written as a TOML role with its tier's reasoning effort", () => {
  const native = createLegacyPluginAgentModels().writeNativeAgent({ flavor: "codex", cap: null, within,
    text: `${frontmatter}---\nBody\n`, tier: "balanced" });

  expect(native).toEqual(accepted({ within: "agents/rin-x-agent.toml",
    text: "name = \"rin-x-agent\"\ndescription = \"Reviews things carefully.\"\n" +
      "model_reasoning_effort = \"medium\"\ndeveloper_instructions = \"Body\"\n" }));
});

test("a Codex agent that still holds a token is refused", () => {
  const native = createLegacyPluginAgentModels().writeNativeAgent({ flavor: "codex", cap: null, within,
    text: `${frontmatter}---\nRun {{INVOKE}}\n`, tier: null });

  expect(native).toEqual(refused(`${within}: unresolved Codex agent token {{INVOKE}}.`));
});

test("only Codex writes a native agent", () => {
  const native = createLegacyPluginAgentModels().writeNativeAgent({ flavor: "claude", cap: null, within,
    text: judgment, tier: "judgment" });

  expect(native).toEqual(accepted(null));
});

test("an opencode agent's effort is written as its variant", () => {
  const placed = createLegacyPluginAgentModels().placeModel({ flavor: "opencode", cap: "balanced", within, text: judgment });

  expect(placed).toEqual(accepted({ tier: "judgment",
    text: `${frontmatter}variant: medium\ndisallowedTools: Task\n---\nBody\n` }));
});
