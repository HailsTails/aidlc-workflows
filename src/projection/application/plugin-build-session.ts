import { accepted, refused } from "../../kernel/result.ts";
import { reviewerAgentSet } from "../../workflow-definition/domain/method-participation.ts";
import type { AuthoredPluginBuild } from "../../workflow-definition/domain/authored-method.ts";
import { pluginTokensForHost } from "../../workflow-definition/domain/plugin-tokens.ts";
import { channelTokens } from "../domain/channel-tokens.ts";
import { projectPluginDocuments } from "./plugin-documents.ts";
import { projectPluginNativeInvocations } from "./plugin-native-invocations.ts";
import { projectPluginRuntimes } from "./plugin-runtimes.ts";
import type { PluginBuildSession, PluginBuildView, PluginSessionPorts } from "./ports/plugin-session.ts";

const projectPlugin: (ports: PluginSessionPorts, request: Parameters<PluginBuildSession["project"]>[0]) =>
  ReturnType<PluginBuildSession["project"]> = async (ports, request) => {
  const target = ports.readTarget({ host: request.host });
  if (!target.ok) return target;
  const pluginFolder = new URL(`${encodeURIComponent(request.plugin.directory)}/`, ports.sources);
  const emitted = ports.projector.project({ plugin: request.plugin.plugin, pluginFolder,
    host: request.host, target: target.value, output: request.output,
    boundary: request.boundary, channel: request.channel, reviewerAgents: request.reviewerAgents });
  if (!emitted.ok) return refused([emitted.refusal]);
  const documents = await projectPluginDocuments({ files: ports.documentFiles, emitted: emitted.value.output,
    plugin: request.plugin.plugin, host: request.host,
    documentHost: { directory: request.host.directory, rulesFolder: target.value.rulesFolder,
      commands: channelTokens({ channel: "copy", directory: request.host.directory,
        prefix: ports.commands.prefix, namespace: ports.commands.namespace }) },
    pluginTokens: pluginTokensForHost({ tokens: request.plugin.tokens, host: request.host.distribution }),
    agents: ports.agentModels, models: { flavor: target.value.tierFlavor, cap: request.modelCap } });
  if (!documents.ok) return refused([documents.refusal]);
  const runtimes = await projectPluginRuntimes({ files: ports.documentFiles, compiler: ports.runtimeCompiler,
    pluginFolder, contents: emitted.value.contents, plugin: request.plugin.plugin, host: request.host });
  if (!runtimes.ok) return refused([runtimes.refusal]);
  if (request.channel === "copy") return accepted(emitted.value.output);
  const native = await projectPluginNativeInvocations({ files: ports.documentFiles, output: emitted.value.output,
    plugin: request.plugin.plugin, host: request.host, commands: ports.commands });
  return native.ok ? native : refused([native.refusal]);
};

const pluginCatalogues = (ports: PluginSessionPorts, request: Parameters<PluginBuildView["catalogues"]>[0]) => {
  const readings = request.hosts.map((host) => {
    const target = ports.readTarget({ host });
    return target.ok ? accepted({ host, target: target.value }) : target;
  });
  const failures = readings.flatMap((reading) => reading.ok ? [] : reading.refusal);
  if (failures.length > 0) return refused(failures);
  const written = ports.projector.writeCatalogues({ output: request.output,
    targets: readings.flatMap((reading) => reading.ok ? [reading.value] : []) });
  return written.ok ? written : refused([written.refusal]);
};

export const createPluginBuildSession = (ports: PluginSessionPorts): PluginBuildSession => {
  let loaded: AuthoredPluginBuild | null = null;
  return {
    load: async (request) => {
      const captured = await ports.loadMethod(request);
      if (captured.ok) loaded = captured.value;
      return captured;
    },
    forBuild: () => {
      const captured = loaded;
      return captured ? accepted({
        emit: (request) => projectPlugin(ports, { ...request, reviewerAgents: reviewerAgentSet(captured.method) }),
        catalogues: (request) => pluginCatalogues(ports, request),
      }) : refused([{ kind: "render-failed", concept: "host-data", name: "plugin-build",
        reason: "Load the plugin Method before building its projections." }]);
    },
    project: (request) => projectPlugin(ports, request),
  };
};
