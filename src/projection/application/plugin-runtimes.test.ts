import { expect, mock, test } from "bun:test";
import { accept } from "../../kernel/fixtures/accept.ts";
import { host } from "../../kernel/fixtures/values.fixture.ts";
import { accepted, refused } from "../../kernel/result.ts";
import { sourcePath } from "../../kernel/values.ts";
import { pluginId } from "../../workflow-definition/domain/identities.ts";
import type { PluginRuntimeCompiler } from "./ports/plugin-runtimes.ts";
import { preparePluginRuntimes, projectPluginRuntimes, type PluginRuntimeFiles } from "./plugin-runtimes.ts";

const pluginFolder = new URL("file:///plugins/rin/");
const source = { within: "tools/guard.ts", text: "fixture" };

const packageCompiler = (): PluginRuntimeCompiler => ({
  scan: () => ({ imports: ["zod", "./reader.ts"], exports: ["guard"], hasUnsupportedImportMeta: false,
    hasPackageImports: true }),
  declare: () => accepted({ text: "export declare const guard: () => boolean;\n", companions: [] }),
  bundle: async () => accepted("export const guard = () => true;\n"),
});

test("a module that imports a package keeps its path and gains runtime and declaration companions", async () => {
  const prepared = await preparePluginRuntimes({ compiler: packageCompiler(), pluginFolder,
    occupied: ["tools/guard.ts"], sources: [source] });

  expect(prepared).toEqual(accepted([
    { within: "tools/guard.ts", text: 'export * from "./guard.runtime.js";\n' },
    { within: "tools/guard.runtime.js", text: "export const guard = () => true;\n" },
    { within: "tools/guard.runtime.d.ts", text: "export declare const guard: () => boolean;\n" },
  ]));
});

test("a default export is kept on the authored path", async () => {
  const compiler: PluginRuntimeCompiler = { ...packageCompiler(), scan: () => ({ imports: ["zod"],
    exports: ["default"], hasUnsupportedImportMeta: false, hasPackageImports: true }) };

  const prepared = await preparePluginRuntimes({ compiler, pluginFolder, occupied: ["tools/guard.ts"],
    sources: [source] });

  expect(prepared.ok && prepared.value[0]).toEqual({ within: "tools/guard.ts",
    text: 'export * from "./guard.runtime.js";\nexport { default } from "./guard.runtime.js";\n' });
});

test("a module without package imports is left as authored", async () => {
  const compiler: PluginRuntimeCompiler = { ...packageCompiler(), scan: () => ({ imports: ["node:fs", "./reader.ts"],
    exports: ["guard"], hasUnsupportedImportMeta: false, hasPackageImports: false }) };

  expect(await preparePluginRuntimes({ compiler, pluginFolder, occupied: ["tools/guard.ts"], sources: [source] }))
    .toEqual(accepted([]));
});

test("an authored file in a companion's place is refused before compiling", async () => {
  const declare = mock<PluginRuntimeCompiler["declare"]>();

  const prepared = await preparePluginRuntimes({ compiler: { ...packageCompiler(), declare }, pluginFolder,
    occupied: ["tools/guard.ts", "tools/guard.runtime.d.ts"], sources: [source] });

  expect(prepared).toEqual(refused("plugin runtime companion collides with projected file: tools/guard.runtime.d.ts"));
  expect(declare).not.toHaveBeenCalled();
});

test("two sources that would share a companion are refused", async () => {
  const prepared = await preparePluginRuntimes({ compiler: packageCompiler(), pluginFolder,
    occupied: ["tools/guard.ts", "tools/guard.js"], sources: [source, { within: "tools/guard.js", text: "second" }] });

  expect(prepared).toEqual(refused("plugin runtime companion collides with projected file: tools/guard.runtime.js"));
});

test("a module whose import.meta use bundling would change is refused", async () => {
  const compiler: PluginRuntimeCompiler = { ...packageCompiler(), scan: () => ({ imports: ["zod"],
    exports: ["guard"], hasUnsupportedImportMeta: true, hasPackageImports: true }) };

  expect(await preparePluginRuntimes({ compiler, pluginFolder, occupied: ["tools/guard.ts"], sources: [source] }))
    .toEqual(refused("plugin runtime companion would change import.meta semantics: tools/guard.ts"));
});

test("only the module's relative imports stay outside its bundle", async () => {
  const bundle = mock<PluginRuntimeCompiler["bundle"]>().mockResolvedValue(accepted("runtime"));

  await preparePluginRuntimes({ compiler: { ...packageCompiler(), bundle }, pluginFolder,
    occupied: ["tools/guard.ts"], sources: [source] });

  expect(bundle).toHaveBeenCalledWith({ pluginFolder, within: "tools/guard.ts", relativeImports: ["./reader.ts"] });
});

test("a declaration the compiler refuses refuses the preparation", async () => {
  const compiler: PluginRuntimeCompiler = { ...packageCompiler(), declare: () => refused("declaration rejected") };

  expect(await preparePluginRuntimes({ compiler, pluginFolder, occupied: ["tools/guard.ts"], sources: [source] }))
    .toEqual(refused("declaration rejected"));
});

test("only runtime modules under tools and hooks are read, and companions land in the plugin's folder",
  async () => {
    const readTree = mock<PluginRuntimeFiles["readTree"]>().mockResolvedValue(accepted({ unreadable: [],
      files: [{ path: accept(sourcePath("tools/guard.ts")), content: { kind: "text" as const, text: "fixture" } }] }));
    const writeFile = mock<PluginRuntimeFiles["writeFile"]>().mockImplementation(async ({ file }) => accepted(file));
    const contents = new URL("file:///output/.kiro/aidlc-plugins/rin/");

    await projectPluginRuntimes({ files: { readTree, writeFile }, compiler: packageCompiler(), pluginFolder, contents,
      plugin: accept(pluginId("rin")), host: host({ name: "first", directory: ".first" }) });

    const select = readTree.mock.calls[0]?.[0].select;
    expect([select?.({ within: "tools", kind: "folder" }), select?.({ within: "tools/test-fixtures", kind: "folder" }),
      select?.({ within: "hooks/guard.test.ts", kind: "file" }), select?.({ within: "stages", kind: "folder" })])
      .toEqual(["read", "skip", "skip", "skip"]);
    expect(writeFile.mock.calls.map(([request]) => request.file.href)).toEqual([
      `${contents.href}tools/guard.ts`, `${contents.href}tools/guard.runtime.js`, `${contents.href}tools/guard.runtime.d.ts`]);
  });

test("a companion that cannot be written refuses the emission for that plugin and host", async () => {
  const readTree = mock<PluginRuntimeFiles["readTree"]>().mockResolvedValue(accepted({ unreadable: [],
    files: [{ path: accept(sourcePath("tools/guard.ts")), content: { kind: "text" as const, text: "fixture" } }] }));
  const writeFile = mock<PluginRuntimeFiles["writeFile"]>()
    .mockResolvedValue(refused({ kind: "unwritable", code: "permission-denied" }));
  const first = host({ name: "first", directory: ".first" });
  const plugin = accept(pluginId("rin"));

  const projected = await projectPluginRuntimes({ files: { readTree, writeFile }, compiler: packageCompiler(),
    pluginFolder, contents: new URL("file:///output/"), plugin, host: first });

  expect(projected).toEqual(refused({ kind: "plugin-emit-failed", plugin, host: first.distribution,
    reason: "A plugin runtime companion could not be written (permission-denied)." }));
});
