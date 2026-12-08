import type { FileContent } from "../../kernel/file-content.ts";
import type { FileSystem, TreeFile, TreeSelection } from "../../kernel/file-system-port.ts";
import type { HostIdentity } from "../../kernel/host.ts";
import { accepted, refused, type Result } from "../../kernel/result.ts";
import type { PluginId } from "../../workflow-definition/domain/identities.ts";
import type { PluginTokenValues } from "../../workflow-definition/domain/plugin-tokens.ts";
import { bindPluginDocument, isPluginAgentDocument, type PluginDocumentHost } from "../domain/plugin-document.ts";
import type { ProjectionRefusal } from "../domain/projection.ts";
import type { PluginAgentModelPolicy, PluginAgentModels } from "./ports/plugin-agents.ts";

export type PluginDocumentFiles = Pick<FileSystem, "readTree" | "writeFile">;

type ProjectedDocument = { readonly within: string; readonly text: string };

type DocumentProjection = {
  readonly documentHost: PluginDocumentHost;
  readonly pluginTokens: PluginTokenValues;
  readonly agents: PluginAgentModels;
  readonly models: PluginAgentModelPolicy;
};

const markdownDocuments: TreeSelection = (entry) =>
  entry.kind === "folder" || entry.within.endsWith(".md") ? "read" : "skip";

const textOf = (content: FileContent): string => content.kind === "text" ? content.text
  : new TextDecoder("utf-8", { ignoreBOM: true }).decode(content.bytes);

const projectAgent = (request: DocumentProjection & ProjectedDocument):
  Result<readonly ProjectedDocument[], string> => {
  const placed = request.agents.placeModel({ ...request.models, within: request.within, text: request.text });
  if (!placed.ok) return placed;
  const text = bindPluginDocument({ text: placed.value.text, host: request.documentHost,
    pluginTokens: request.pluginTokens });
  const native = request.agents.writeNativeAgent({ ...request.models, within: request.within, text,
    tier: placed.value.tier });
  if (!native.ok) return native;
  return accepted([{ within: request.within, text }, ...(native.value ? [native.value] : [])]);
};

const projectDocument = (request: DocumentProjection & { readonly file: TreeFile }):
  Result<readonly ProjectedDocument[], string> => {
  const document = { within: request.file.path, text: textOf(request.file.content) };
  return isPluginAgentDocument(document.within) ? projectAgent({ ...request, ...document })
    : accepted([{ within: document.within, text: bindPluginDocument({ text: document.text,
      host: request.documentHost, pluginTokens: request.pluginTokens }) }]);
};

export const projectPluginDocuments = async (request: DocumentProjection & {
  readonly files: PluginDocumentFiles;
  readonly emitted: URL;
  readonly plugin: PluginId;
  readonly host: HostIdentity;
}): Promise<Result<URL, ProjectionRefusal>> => {
  const failure = (reason: string) => refused<ProjectionRefusal>({ kind: "plugin-emit-failed",
    plugin: request.plugin, host: request.host.distribution, reason });
  const reading = await request.files.readTree({ folder: request.emitted, select: markdownDocuments });
  if (!reading.ok) return failure(`The emitted plugin could not be read (${reading.refusal.code}).`);
  const [unreadable] = reading.value.unreadable;
  if (unreadable) return failure(`${unreadable.within} could not be read (${unreadable.code}).`);
  const projected = reading.value.files.map((file) => projectDocument({ ...request, file }));
  const refusal = projected.find((document) => !document.ok);
  if (refusal && !refusal.ok) return failure(refusal.refusal);
  const writes = await Promise.all(projected.flatMap((document) => document.ok ? document.value : [])
    .map((document) => request.files.writeFile({
      file: new URL(document.within.split("/").map(encodeURIComponent).join("/"), request.emitted),
      content: { kind: "text", text: document.text } })));
  const unwritten = writes.find((write) => !write.ok);
  return unwritten && !unwritten.ok
    ? failure(`A plugin document could not be written (${unwritten.refusal.code}).`)
    : accepted(request.emitted);
};
