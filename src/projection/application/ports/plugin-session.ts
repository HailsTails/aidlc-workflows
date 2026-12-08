import type { HostIdentity } from "../../../kernel/host.ts";
import type { Result } from "../../../kernel/result.ts";
import type { KernelRefusal } from "../../../kernel/values.ts";
import type { AuthoredCoreMethod, AuthoredPluginBuild, PluginBuildTarget }
  from "../../../workflow-definition/domain/authored-method.ts";
import type { MethodRefusal } from "../../../workflow-definition/domain/refusals.ts";
import type { HostPluginTarget } from "../../domain/host-surface.ts";
import type { ProjectionRefusal } from "../../domain/projection.ts";
import type { DistributionChannel } from "../../domain/projected-file.ts";
import type { NativeCommandRoutes } from "../../domain/native-command.ts";
import type { PluginDocumentFiles } from "../plugin-documents.ts";
import type { Tier } from "../../../workflow-definition/domain/vocabulary.ts";
import type { PluginAgentModels } from "./plugin-agents.ts";
import type { PluginRuntimeCompiler } from "./plugin-runtimes.ts";
import type { PluginProjector } from "./plugins.ts";

export type PluginEmission = {
  readonly plugin: PluginBuildTarget; readonly host: HostIdentity;
  readonly output: URL; readonly boundary: URL; readonly channel: DistributionChannel;
  readonly modelCap: Tier | null;
};

export type PluginBuildView = {
  emit(request: PluginEmission): Promise<Result<URL, readonly (KernelRefusal | ProjectionRefusal)[]>>;
  catalogues(request: { readonly output: URL; readonly hosts: readonly HostIdentity[] }):
    Result<readonly string[], readonly (KernelRefusal | ProjectionRefusal)[]>;
};

export type PluginBuildSession = {
  load(request: { readonly core: AuthoredCoreMethod }): Promise<Result<AuthoredPluginBuild, readonly MethodRefusal[]>>;
  forBuild(): Result<PluginBuildView, readonly ProjectionRefusal[]>;
  project(request: PluginEmission & { readonly reviewerAgents: ReadonlySet<string> }):
    Promise<Result<URL, readonly (KernelRefusal | ProjectionRefusal)[]>>;
};

export type PluginSessionPorts = {
  readonly loadMethod: PluginBuildSession["load"];
  readonly projector: PluginProjector;
  readonly sources: URL;
  readonly documentFiles: PluginDocumentFiles;
  readonly agentModels: PluginAgentModels;
  readonly runtimeCompiler: PluginRuntimeCompiler;
  readonly commands: NativeCommandRoutes;
  readonly readTarget: (request: { readonly host: HostIdentity }) =>
    Result<HostPluginTarget, readonly (KernelRefusal | ProjectionRefusal)[]>;
};
