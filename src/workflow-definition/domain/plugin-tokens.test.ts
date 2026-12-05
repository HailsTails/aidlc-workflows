import { expect, test } from "bun:test";
import { NO_PLUGIN_TOKENS, pluginTokensForHost } from "./plugin-tokens.ts";

test("a host's own token value replaces the shared value and the other shared values remain", () => {
  const tokens = { shared: { "{{TOOL}}": "git worktree add", "{{OPERATOR}}": "the operator" },
    byHost: { claude: { "{{TOOL}}": "the EnterWorktree tool" } } };

  const values = pluginTokensForHost({ tokens, host: "claude" });

  expect(values).toEqual({ "{{TOOL}}": "the EnterWorktree tool", "{{OPERATOR}}": "the operator" });
});

test("a host with no values of its own gets the shared values", () => {
  const tokens = { shared: { "{{OPERATOR}}": "the operator" }, byHost: { claude: { "{{OPERATOR}}": "you" } } };

  const values = pluginTokensForHost({ tokens, host: "codex" });

  expect(values).toEqual({ "{{OPERATOR}}": "the operator" });
});

test("a plugin that declares no tokens has no values on any host", () => {
  expect(pluginTokensForHost({ tokens: NO_PLUGIN_TOKENS, host: "claude" })).toEqual({});
});
