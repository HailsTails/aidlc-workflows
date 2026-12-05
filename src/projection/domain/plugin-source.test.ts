import { expect, test } from "bun:test";
import { classifyPluginSource, isPluginRuntimeModule } from "./plugin-source.ts";

test.each([
  ["tools/guard.ts", "runtime"],
  ["tools/guard.test.ts", "test"],
  ["hooks/nested/guard.spec.mjs", "test"],
  ["tools/test-fixtures/input.json", "test-fixture"],
  ["tools/__tests__/case.ts", "unsupported"],
  ["knowledge/agent/fixtures/case.md", "unsupported"],
] as const)("%s is a %s source", (within, kind) => {
  expect(classifyPluginSource(within)).toBe(kind);
});

test.each([
  ["tools/guard.ts", true],
  ["hooks/guard.mjs", true],
  ["tools/guard.d.ts", false],
  ["tools/data/board.json", false],
  ["tools/guard.test.ts", false],
] as const)("%s is a runtime module: %p", (within, runtime) => {
  expect(isPluginRuntimeModule(within)).toBe(runtime);
});
