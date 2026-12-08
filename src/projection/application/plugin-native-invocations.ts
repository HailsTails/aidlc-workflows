import type { FileContent } from "../../kernel/file-content.ts";
import { readEveryEntry, type FileSystem } from "../../kernel/file-system-port.ts";
import type { HostIdentity } from "../../kernel/host.ts";
import { accepted, refused, type Result } from "../../kernel/result.ts";
import type { PluginId } from "../../workflow-definition/domain/identities.ts";
import { projectNativeInvocations } from "../domain/legacy-native-source.ts";
import type { NativeCommandRoutes } from "../domain/native-command.ts";
import { escapeRegExp, nativeInvocationLeftovers } from "../domain/native-leftovers.ts";
import type { ProjectionRefusal } from "../domain/projection.ts";

export type PluginNativeFiles = Pick<FileSystem, "readTree" | "writeFile">;

const isInvocationText = (path: string): boolean => /\.(?:md|mdc|json|toml|hook|[cm]?[jt]s)$/.test(path);

const shippedSensorCommands = (request: {
  readonly path: string; readonly text: string; readonly commands: NativeCommandRoutes;
  readonly present: ReadonlySet<string>;
}): readonly string[] => {
  const [, root, id] = /^(?:(.*)\/)?sensors\/aidlc-([a-z0-9-]+)\.md$/.exec(request.path) ?? [];
  if (id === undefined) return [];
  const tool = `${root === undefined ? "" : `${root}/`}tools/aidlc-sensor-${id}.ts`;
  const command = escapeRegExp(`command: ${request.commands.trusted(`sensor-${id}`)}`);
  const line = new RegExp(String.raw`^${command}\r?\n`, "m").exec(request.text)?.[0];
  return request.present.has(tool) && line !== undefined ? [line] : [];
};

const decodeText = (content: FileContent): string => content.kind === "text" ? content.text
  : new TextDecoder("utf-8", { ignoreBOM: true }).decode(content.bytes);

export const projectPluginNativeInvocations = async (request: {
  readonly files: PluginNativeFiles;
  readonly output: URL;
  readonly plugin: PluginId;
  readonly host: HostIdentity;
  readonly commands: NativeCommandRoutes;
}): Promise<Result<URL, ProjectionRefusal>> => {
  const failure = (reason: string) => refused<ProjectionRefusal>({ kind: "plugin-emit-failed",
    plugin: request.plugin, host: request.host.distribution, reason });
  const reading = await request.files.readTree({ folder: request.output, select: readEveryEntry });
  if (!reading.ok) return failure(`The plugin's native tree could not be read (${reading.refusal.code}).`);
  const [unreadable] = reading.value.unreadable;
  if (unreadable) return failure(`${unreadable.within} could not be read (${unreadable.code}).`);
  const projected = reading.value.files.filter((file) => isInvocationText(file.path)).map((file) => {
    const authored = decodeText(file.content);
    return { path: file.path, authored, text: projectNativeInvocations({ text: authored, host: request.host,
      commands: request.commands }) };
  });
  const present: ReadonlySet<string> = new Set(reading.value.files.map((file) => file.path));
  const leftovers = projected.flatMap((file) => nativeInvocationLeftovers({ path: file.path, text: file.text,
    directory: request.host.directory, routes: request.commands,
    generated: shippedSensorCommands({ path: file.path, text: file.text, commands: request.commands, present }) })
    .map((reason) => reason.startsWith(`${file.path}:`) ? reason : `${file.path}: ${reason}`));
  if (leftovers.length > 0) return failure(`Native invocation projection failed:\n${leftovers.join("\n")}`);
  const writes = await Promise.all(projected.filter((file) => file.text !== file.authored).map((file) =>
    request.files.writeFile({ file: new URL(file.path.split("/").map(encodeURIComponent).join("/"), request.output),
      content: { kind: "text", text: file.text } })));
  const unwritten = writes.find((write) => !write.ok);
  return unwritten && !unwritten.ok
    ? failure(`A native plugin file could not be written (${unwritten.refusal.code}).`)
    : accepted(request.output);
};
