import { expect, test } from "bun:test";
import type { NativeCommandRoutes } from "./native-command.ts";
import { nativeInvocationLeftovers } from "./native-leftovers.ts";

const routes = (unresolvable: NativeCommandRoutes["unresolvable"] = () => []): NativeCommandRoutes => ({
  prefix: "aidlc engine", namespace: "engine", delegates: ["doctor"], adapterHooks: new Set(),
  trusted: (suffix) => `aidlc engine ${suffix}`, unresolvable });

test("a fully projected text has no leftovers", () => {
  const request = { path: "skills/x.md", text: "aidlc engine doctor", directory: ".fixture", routes: routes(),
    generated: [] };

  const leftovers = nativeInvocationLeftovers(request);

  expect(leftovers).toEqual([]);
});

test("each surviving copy-era spelling is named in the order the release reports them", () => {
  const text = '{{INVOKE}}\nbun .fixture/tools/aidlc-state.ts\nbun aidlc-doctor.ts\naidlc engine utility x\n' +
    '{"allowedCommands": ["bun .fixture/tools/x"]}';

  const leftovers = nativeInvocationLeftovers({ path: ".fixture/agents/x.json", directory: ".fixture",
    routes: routes(), generated: [], text });

  expect(leftovers).toEqual(["unexpanded {{INVOKE}}", "bun invocation survived native projection",
    "bare bun invocation survived native projection", "retired engine alias survived native projection",
    "bun allowlist survived native projection"]);
});

test("generated text is blanked line for line before routes are resolved", () => {
  const seen: string[] = [];
  const recording = routes(({ text }) => { seen.push(text); return []; });

  nativeInvocationLeftovers({ path: "x.md", text: "keep\ngenerated\nline", directory: ".fixture",
    routes: recording, generated: ["generated\nline"] });

  expect(seen).toEqual(["keep\n\n"]);
});

test("an unresolvable route is reported as the routes describe it", () => {
  const request = { path: "x.md", text: "aidlc engine nowhere", directory: ".fixture",
    routes: routes(({ file }) => [`${file}:1: unresolvable`]), generated: [] };

  const leftovers = nativeInvocationLeftovers(request);

  expect(leftovers).toEqual(["x.md:1: unresolvable"]);
});
