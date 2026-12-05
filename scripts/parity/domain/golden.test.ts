import { describe, expect, test } from "bun:test";
import { goldenGroupOf, rinPluginGroupOf } from "./golden.ts";

const HOSTS = ["claude", "codex"];

describe("rinPluginGroupOf", () => {
  test("groups a Rin plugin file under its host in both output roots", () => {
    expect(rinPluginGroupOf({ path: "dist/plugins/rin/claude/agents/a.md", harnesses: HOSTS })).toBe("claude");
    expect(rinPluginGroupOf({ path: "dist-release/plugins/rin/codex/hooks/b.ts", harnesses: HOSTS })).toBe("codex");
  });

  test("leaves out other plugins, core trees and unknown hosts", () => {
    expect(rinPluginGroupOf({ path: "dist/plugins/test-pro/claude/agents/a.md", harnesses: HOSTS })).toBeUndefined();
    expect(rinPluginGroupOf({ path: "dist/claude/agents/a.md", harnesses: HOSTS })).toBeUndefined();
    expect(rinPluginGroupOf({ path: "dist/plugins/rin/vim/agents/a.md", harnesses: HOSTS })).toBeUndefined();
    expect(rinPluginGroupOf({ path: "build/plugins/rin/claude/agents/a.md", harnesses: HOSTS })).toBeUndefined();
  });
});

describe("goldenGroupOf", () => {
  test("groups another plugin's file under its host and leaves the Rin plugin to its own golden", () => {
    const testPro = goldenGroupOf({ path: "dist/plugins/test-pro/claude/agents/a.md", harnesses: HOSTS });
    const rin = goldenGroupOf({ path: "dist/plugins/rin/claude/agents/a.md", harnesses: HOSTS });

    expect(testPro).toBe("claude");
    expect(rin).toBeUndefined();
  });
});
