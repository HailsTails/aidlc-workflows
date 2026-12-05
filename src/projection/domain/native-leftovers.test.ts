import { expect, test } from "bun:test";
import type { NativeCommandRoutes } from "./native-command.ts";
import { nativeInvocationLeftovers } from "./native-leftovers.ts";

const routes = (unresolvable: NativeCommandRoutes["unresolvable"] = () => []): NativeCommandRoutes => ({
  prefix: "aidlc engine", namespace: "engine", delegates: ["doctor"], adapterHooks: new Set(),
  trusted: (suffix) => `aidlc engine ${suffix}`, unresolvable });

test("a fully projected text has no leftovers", () => {
  expect(nativeInvocationLeftovers({ path: "skills/x.md", text: "aidlc engine doctor", directory: ".fixture",
    routes: routes(), generated: [] })).toEqual([]);
});

test("each surviving copy-era spelling is named in the order the release reports them", () => {
  expect(nativeInvocationLeftovers({ path: ".fixture/agents/x.json", directory: ".fixture", routes: routes(), generated: [],
    text: '{{INVOKE}}\nbun .fixture/tools/aidlc-state.ts\nbun aidlc-doctor.ts\naidlc engine utility x\n{"allowedCommands": ["bun .fixture/tools/x"]}' }))
    .toEqual(["unexpanded {{INVOKE}}", "bun invocation survived native projection",
      "bare bun invocation survived native projection", "retired engine alias survived native projection",
      "bun allowlist survived native projection"]);
});

test("generated text is blanked line for line before routes are resolved", () => {
  const seen: string[] = [];
  nativeInvocationLeftovers({ path: "x.md", text: "keep\ngenerated\nline", directory: ".fixture",
    routes: routes(({ text }) => { seen.push(text); return []; }), generated: ["generated\nline"] });

  expect(seen).toEqual(["keep\n\n"]);
});

test("an unresolvable route is reported as the routes describe it", () => {
  expect(nativeInvocationLeftovers({ path: "x.md", text: "aidlc engine nowhere", directory: ".fixture",
    routes: routes(({ file }) => [`${file}:1: unresolvable`]), generated: [] })).toEqual(["x.md:1: unresolvable"]);
});
