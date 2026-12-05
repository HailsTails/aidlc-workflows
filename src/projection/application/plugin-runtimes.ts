import type { FileContent } from "../../kernel/file-content.ts";
import type { FileSystem, TreeSelection } from "../../kernel/file-system-port.ts";
import type { HostIdentity } from "../../kernel/host.ts";
import { accepted, refused, type Result } from "../../kernel/result.ts";
import type { PluginId } from "../../workflow-definition/domain/identities.ts";
import { classifyPluginSource, isPluginRuntimeModule } from "../domain/plugin-source.ts";
import type { ProjectionRefusal } from "../domain/projection.ts";
import type { PluginRuntimeCompiler, PluginRuntimeFile } from "./ports/plugin-runtimes.ts";

export type PluginRuntimeFiles = Pick<FileSystem, "readTree" | "writeFile">;

const RUNTIME_FOLDERS: ReadonlySet<string> = new Set(["tools", "hooks"]);

const runtimeSources: TreeSelection = (entry) =>
  RUNTIME_FOLDERS.has(entry.within.split("/")[0] ?? "") && classifyPluginSource(entry.within) === "runtime"
    ? "read" : "skip";

const decodeText = (content: FileContent): string => content.kind === "text" ? content.text
  : new TextDecoder("utf-8", { ignoreBOM: true }).decode(content.bytes);

const describeFacade = (request: { readonly runtimeFile: string; readonly exports: readonly string[] }): string => {
  const leaf = request.runtimeFile.split("/").at(-1);
  return `export * from "./${leaf}";\n` +
    (request.exports.includes("default") ? `export { default } from "./${leaf}";\n` : "");
};

const prepareCompanions = async (request: {
  readonly compiler: PluginRuntimeCompiler;
  readonly pluginFolder: URL;
  readonly occupied: readonly string[];
  readonly prepared: readonly PluginRuntimeFile[];
  readonly source: PluginRuntimeFile;
}): Promise<Result<readonly PluginRuntimeFile[], string>> => {
  const scan = request.compiler.scan({ text: request.source.text });
  if (!scan.hasPackageImports) return accepted([]);
  if (scan.hasUnsupportedImportMeta) {
    return refused(`plugin runtime companion would change import.meta semantics: ${request.source.within}`);
  }
  const stem = request.source.within.replace(/\.[cm]?[jt]s$/, "");
  const runtimeFile = `${stem}.runtime.js`;
  const declarationFile = `${stem}.runtime.d.ts`;
  const occupied = [...request.occupied, ...request.prepared.map(({ within }) => within)];
  const collision = [runtimeFile, declarationFile].find((within) => occupied.includes(within));
  if (collision !== undefined) return refused(`plugin runtime companion collides with projected file: ${collision}`);
  const module = { pluginFolder: request.pluginFolder, within: request.source.within };
  const declaration = request.compiler.declare(module);
  if (!declaration.ok) return declaration;
  const declarationCollision = declaration.value.companions.find((companion) =>
    request.occupied.includes(companion.within) || request.prepared.some((prior) =>
      prior.within === companion.within && prior.text !== companion.text));
  if (declarationCollision !== undefined) {
    return refused(`plugin declaration companion collides with projected file: ${declarationCollision.within}`);
  }
  const runtime = await request.compiler.bundle({ ...module,
    relativeImports: scan.imports.filter((path) => path.startsWith(".")) });
  if (!runtime.ok) return runtime;
  return accepted([
    { within: request.source.within, text: describeFacade({ runtimeFile, exports: scan.exports }) },
    { within: runtimeFile, text: runtime.value },
    { within: declarationFile, text: declaration.value.text },
    ...declaration.value.companions.filter((companion) =>
      !request.prepared.some((prior) => prior.within === companion.within)),
  ]);
};

export const preparePluginRuntimes = async (request: {
  readonly compiler: PluginRuntimeCompiler;
  readonly pluginFolder: URL;
  readonly occupied: readonly string[];
  readonly sources: readonly PluginRuntimeFile[];
}): Promise<Result<readonly PluginRuntimeFile[], string>> => {
  let prepared: readonly PluginRuntimeFile[] = [];
  for (const source of request.sources) {
    const companions = await prepareCompanions({ ...request, prepared, source });
    if (!companions.ok) return companions;
    prepared = [...prepared, ...companions.value];
  }
  return accepted(prepared);
};

export const projectPluginRuntimes = async (request: {
  readonly files: PluginRuntimeFiles;
  readonly compiler: PluginRuntimeCompiler;
  readonly pluginFolder: URL;
  readonly contents: URL;
  readonly plugin: PluginId;
  readonly host: HostIdentity;
}): Promise<Result<URL, ProjectionRefusal>> => {
  const failure = (reason: string) => refused<ProjectionRefusal>({ kind: "plugin-emit-failed",
    plugin: request.plugin, host: request.host.distribution, reason });
  const reading = await request.files.readTree({ folder: request.pluginFolder, select: runtimeSources });
  if (!reading.ok) return failure(`The plugin's runtime sources could not be read (${reading.refusal.code}).`);
  const [unreadable] = reading.value.unreadable;
  if (unreadable) return failure(`${unreadable.within} could not be read (${unreadable.code}).`);
  const occupied = reading.value.files.map((file) => file.path);
  const prepared = await preparePluginRuntimes({ compiler: request.compiler, pluginFolder: request.pluginFolder,
    occupied, sources: reading.value.files.filter((file) => isPluginRuntimeModule(file.path))
      .map((file) => ({ within: file.path, text: decodeText(file.content) })) });
  if (!prepared.ok) return failure(prepared.refusal);
  const writes = await Promise.all(prepared.value.map((artifact) => request.files.writeFile({
    file: new URL(artifact.within.split("/").map(encodeURIComponent).join("/"), request.contents),
    content: { kind: "text", text: artifact.text } })));
  const unwritten = writes.find((write) => !write.ok);
  return unwritten && !unwritten.ok
    ? failure(`A plugin runtime companion could not be written (${unwritten.refusal.code}).`)
    : accepted(request.contents);
};
