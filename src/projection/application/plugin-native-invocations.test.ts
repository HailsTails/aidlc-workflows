import { expect, mock, test } from "bun:test";
import { accept } from "../../kernel/fixtures/accept.ts";
import { host } from "../../kernel/fixtures/values.fixture.ts";
import { accepted, refused } from "../../kernel/result.ts";
import { sourcePath } from "../../kernel/values.ts";
import { pluginId } from "../../workflow-definition/domain/identities.ts";
import type { NativeCommandRoutes } from "../domain/native-command.ts";
import { projectPluginNativeInvocations, type PluginNativeFiles } from "./plugin-native-invocations.ts";

const routes: NativeCommandRoutes = { prefix: "aidlc engine", namespace: "engine", delegates: ["state"],
  adapterHooks: new Set(), trusted: (suffix) => `aidlc engine ${suffix}`, unresolvable: () => [] };
const first = host({ name: "first", directory: ".first" });
const plugin = accept(pluginId("rin"));
const output = new URL("file:///dist-release/plugins/rin/first/");

const treeOf = (files: Readonly<Record<string, string>>) => mock<PluginNativeFiles["readTree"]>().mockResolvedValue(
  accepted({ unreadable: [], files: Object.entries(files).map(([within, text]) => ({
    path: accept(sourcePath(within)), content: { kind: "text" as const, text } })) }));

const writer = () => mock<PluginNativeFiles["writeFile"]>().mockImplementation(async ({ file }) => accepted(file));

test("copy-era invocations in the plugin's text files are rewritten to the native routes", async () => {
  const writeFile = writer();
  const readTree = treeOf({ "skills/a b.md": "run bun .first/tools/aidlc-state.ts show",
    "tools/guard.runtime.js": 'spawn("bun .first/tools/aidlc.ts engine hook x")' });

  const projected = await projectPluginNativeInvocations({ files: { readTree, writeFile }, output, plugin,
    host: first, commands: routes });

  expect(projected).toEqual(accepted(output));
  expect(writeFile.mock.calls.map(([request]) => request)).toEqual([
    { file: new URL("skills/a%20b.md", output), content: { kind: "text", text: "run aidlc engine state show" } },
    { file: new URL("tools/guard.runtime.js", output), content: { kind: "text", text: 'spawn("aidlc engine hook x")' } },
  ]);
});

test("files the native routes leave unchanged and files that are not invocation text are not rewritten", async () => {
  const writeFile = writer();
  const readTree = treeOf({ "skills/a.md": "aidlc engine state show", "assets/logo.svg": "bun .first/tools/aidlc.ts" });

  await projectPluginNativeInvocations({ files: { readTree, writeFile }, output, plugin, host: first, commands: routes });

  expect(writeFile).not.toHaveBeenCalled();
});

test("a copy-era spelling the native routes cannot express refuses the emission before anything is written", async () => {
  const writeFile = writer();
  const readTree = treeOf({ "skills/a.md": "bun x/.first/tools/aidlc-state.ts", "skills/b.md": "bun .first/tools/aidlc.ts" });

  const projected = await projectPluginNativeInvocations({ files: { readTree, writeFile }, output, plugin,
    host: first, commands: routes });

  expect(projected).toEqual(refused({ kind: "plugin-emit-failed", plugin, host: first.distribution,
    reason: "Native invocation projection failed:\nskills/a.md: bun invocation survived native projection" }));
  expect(writeFile).not.toHaveBeenCalled();
});

test("an unreadable file in the native tree refuses the emission", async () => {
  const readTree = mock<PluginNativeFiles["readTree"]>().mockResolvedValue(accepted({ files: [],
    unreadable: [{ within: "skills/a.md", code: "permission-denied" }] }));

  const projected = await projectPluginNativeInvocations({ files: { readTree, writeFile: writer() }, output, plugin,
    host: first, commands: routes });

  expect(projected).toEqual(refused({ kind: "plugin-emit-failed", plugin, host: first.distribution,
    reason: "skills/a.md could not be read (permission-denied)." }));
});

test("a rewritten file that cannot be written refuses the emission", async () => {
  const writeFile = mock<PluginNativeFiles["writeFile"]>()
    .mockResolvedValue(refused({ kind: "unwritable", code: "permission-denied" }));

  const readTree = treeOf({ "a.md": "bun .first/tools/aidlc.ts" });

  const projected = await projectPluginNativeInvocations({ files: { readTree, writeFile }, output, plugin,
    host: first, commands: routes });

  expect(projected).toEqual(refused({ kind: "plugin-emit-failed", plugin, host: first.distribution,
    reason: "A native plugin file could not be written (permission-denied)." }));
});

test("a plugin sensor whose tool ships beside it keeps its command, and one without its tool is refused", async () => {
  const commands: NativeCommandRoutes = { ...routes,
    unresolvable: ({ file, text }) => text.includes("sensor-") ? [`${file}: unresolvable`] : [] };
  const sensor = "---\ncommand: bun .first/tools/aidlc-sensor-coverage.ts\n---\n";
  const readTree = treeOf({ "nested/sensors/aidlc-coverage.md": sensor, "nested/tools/aidlc-sensor-coverage.ts": "",
    "sensors/aidlc-orphan.md": "---\ncommand: bun .first/tools/aidlc-sensor-orphan.ts\n---\n" });

  const projected = await projectPluginNativeInvocations({ files: { readTree, writeFile: writer() }, output, plugin,
    host: first, commands });

  expect(projected).toEqual(refused({ kind: "plugin-emit-failed", plugin, host: first.distribution,
    reason: "Native invocation projection failed:\nsensors/aidlc-orphan.md: unresolvable" }));
});

test("only the shipped sensor's own command line is set aside, not a longer command that starts with it", async () => {
  const commands: NativeCommandRoutes = { ...routes,
    unresolvable: ({ file, text }) => text.includes("sensor-") ? [`${file}: unresolvable`] : [] };
  const readTree = treeOf({ "tools/aidlc-sensor-coverage.ts": "",
    "sensors/aidlc-coverage.md": "---\ncommand: bun .first/tools/aidlc-sensor-coverage-extra.ts\n---\n" });

  const projected = await projectPluginNativeInvocations({ files: { readTree, writeFile: writer() }, output, plugin,
    host: first, commands });

  expect(projected).toEqual(refused({ kind: "plugin-emit-failed", plugin, host: first.distribution,
    reason: "Native invocation projection failed:\nsensors/aidlc-coverage.md: unresolvable" }));
});
