import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { accept } from "../../kernel/fixtures/accept.ts";
import { createEsbuildPluginRuntimeCompiler } from "./esbuild-plugin-runtime-compiler.ts";

const LoadedRuntimeSchema = z.object({
  location: z.object({ filename: z.string(), dirname: z.string() }),
  authoredUrl: z.string(), authoredMain: z.boolean(), parsed: z.number(),
  sibling: z.string(), conditional: z.string(), legacy: z.string(),
  __dirname: z.string(), __filename: z.string(),
});

const writePackage = (root: string, name: string, files: Readonly<Record<string, string>>): void => {
  mkdirSync(join(root, "node_modules", name), { recursive: true });
  Object.entries(files).forEach(([file, text]) => writeFileSync(join(root, "node_modules", name, file), text));
};

const createRuntimeCheckout = (root: string): URL => {
  const pluginRoot = join(root, "plugins", "fixture");
  mkdirSync(join(pluginRoot, "tools"), { recursive: true });
  cpSync(dirname(require.resolve("typescript/package.json")), join(root, "node_modules", "typescript"),
    { recursive: true });
  writePackage(root, "location-fixture", { "package.json": '{"name":"location-fixture","main":"index.cjs"}',
    "index.cjs": "module.exports = { filename: __filename, dirname: __dirname };" });
  writePackage(root, "conditional-fixture", {
    "package.json": '{"name":"conditional-fixture","exports":{"bun":"./bun.js","node":"./node.js","default":"./default.js"}}',
    "bun.js": 'export default "bun-selected";', "node.js": 'export default "node-selected";',
    "default.js": 'export default "default-selected";' });
  writePackage(root, "legacy-fixture", { "package.json": '{"name":"legacy-fixture","module":"./module.js","main":"./main.cjs"}',
    "module.js": 'export default "module-selected";', "main.cjs": 'module.exports = "main-selected";' });
  writeFileSync(join(root, "tsconfig.json"), '{"compilerOptions":{"strict":true}}');
  writeFileSync(join(pluginRoot, "tools", "entry.ts"), [
    'import ts from "typescript";',
    'import location from "location-fixture";',
    'import conditional from "conditional-fixture";',
    'import legacy from "legacy-fixture";',
    'export const __dirname = "authored-directory";',
    'export const __filename = "authored-filename";',
    'import { sibling } from "./sibling.ts";',
    "export { location, sibling, conditional, legacy };",
    "export const authoredUrl = import.meta.url;",
    "export const authoredMain = import.meta.main;",
    'export const parsed = ts.createSourceFile("example.ts", "const answer = 42", ts.ScriptTarget.Latest).statements.length;',
    "if (import.meta.main) console.log(JSON.stringify({ main: import.meta.main, url: import.meta.url }));",
    "",
  ].join("\n"));
  return pathToFileURL(`${pluginRoot}/`);
};

test("a bundled companion is the same from any checkout and keeps the authored module's meaning once installed",
  async () => {
    const fixtureRoot = mkdtempSync(join(tmpdir(), "aidlc-runtime-roots-"));
    try {
      const firstRoot = join(fixtureRoot, "first-checkout");
      const secondRoot = join(fixtureRoot, "different", "second-checkout");
      const request = { within: "tools/entry.ts", relativeImports: ["./sibling.ts"] };
      const first = accept(await createEsbuildPluginRuntimeCompiler({ projectRoot: pathToFileURL(`${firstRoot}/`) })
        .bundle({ ...request, pluginFolder: createRuntimeCheckout(firstRoot) }));
      const second = accept(await createEsbuildPluginRuntimeCompiler({ projectRoot: pathToFileURL(`${secondRoot}/`) })
        .bundle({ ...request, pluginFolder: createRuntimeCheckout(secondRoot) }));
      const relocated = join(fixtureRoot, "installed", "tools");
      mkdirSync(relocated, { recursive: true });
      writeFileSync(join(relocated, "entry.runtime.js"), first);
      writeFileSync(join(relocated, "entry.ts"), 'export * from "./entry.runtime.js";');
      writeFileSync(join(relocated, "sibling.ts"), 'export const sibling = "preserved";');
      rmSync(firstRoot, { recursive: true });
      rmSync(secondRoot, { recursive: true });

      const loaded = LoadedRuntimeSchema.parse(await import(pathToFileURL(join(relocated, "entry.runtime.js")).href));
      const direct = spawnSync(process.execPath, [join(relocated, "entry.ts")], {
        cwd: relocated, encoding: "utf-8", timeout: 30000, env: { PATH: "", HOME: fixtureRoot } });

      expect([first === second, first.includes(firstRoot), first.includes('"./sibling.ts"')]).toEqual([true, false, true]);
      expect(loaded).toEqual({ location: { filename: join(relocated, "entry.runtime.js"), dirname: relocated },
        authoredUrl: pathToFileURL(join(relocated, "entry.ts")).href, authoredMain: false, parsed: 1,
        sibling: "preserved", conditional: "bun-selected", legacy: "module-selected",
        __dirname: "authored-directory", __filename: "authored-filename" });
      expect(direct.status).toBe(0);
      expect(JSON.parse(direct.stdout)).toEqual({ main: true, url: pathToFileURL(join(relocated, "entry.ts")).href });
    } finally {
      rmSync(fixtureRoot, { recursive: true, force: true });
    }
  });
