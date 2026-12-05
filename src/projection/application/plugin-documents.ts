import type { FileContent } from "../../kernel/file-content.ts";
import type { FileSystem, TreeSelection } from "../../kernel/file-system-port.ts";
import type { HostIdentity } from "../../kernel/host.ts";
import { accepted, refused, type Result } from "../../kernel/result.ts";
import type { PluginId } from "../../workflow-definition/domain/identities.ts";
import type { PluginTokenValues } from "../../workflow-definition/domain/plugin-tokens.ts";
import { bindPluginDocument, type PluginDocumentHost } from "../domain/plugin-document.ts";
import type { ProjectionRefusal } from "../domain/projection.ts";

export type PluginDocumentFiles = Pick<FileSystem, "readTree" | "writeFile">;

const markdownDocuments: TreeSelection = (entry) =>
  entry.kind === "folder" || entry.within.endsWith(".md") ? "read" : "skip";

const textOf = (content: FileContent): string => content.kind === "text" ? content.text
  : new TextDecoder("utf-8", { ignoreBOM: true }).decode(content.bytes);

export const projectPluginDocuments = async (request: {
  readonly files: PluginDocumentFiles;
  readonly emitted: URL;
  readonly plugin: PluginId;
  readonly host: HostIdentity;
  readonly documentHost: PluginDocumentHost;
  readonly pluginTokens: PluginTokenValues;
}): Promise<Result<URL, ProjectionRefusal>> => {
  const failure = (reason: string) => refused<ProjectionRefusal>({ kind: "plugin-emit-failed",
    plugin: request.plugin, host: request.host.distribution, reason });
  const reading = await request.files.readTree({ folder: request.emitted, select: markdownDocuments });
  if (!reading.ok) return failure(`The emitted plugin could not be read (${reading.refusal.code}).`);
  const [unreadable] = reading.value.unreadable;
  if (unreadable) return failure(`${unreadable.within} could not be read (${unreadable.code}).`);
  const writes = await Promise.all(reading.value.files.map((file) => request.files.writeFile({
    file: new URL(file.path.split("/").map(encodeURIComponent).join("/"), request.emitted),
    content: { kind: "text", text: bindPluginDocument({ text: textOf(file.content),
      host: request.documentHost, pluginTokens: request.pluginTokens }) } })));
  const unwritten = writes.find((write) => !write.ok);
  return unwritten && !unwritten.ok
    ? failure(`A plugin document could not be written (${unwritten.refusal.code}).`)
    : accepted(request.emitted);
};
