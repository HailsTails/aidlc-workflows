import type { Result } from "../../../kernel/result.ts";

export type PluginRuntimeFile = { readonly within: string; readonly text: string };

export type PluginModuleScan = {
  readonly imports: readonly string[];
  readonly exports: readonly string[];
  readonly hasUnsupportedImportMeta: boolean;
  readonly hasPackageImports: boolean;
};

export type PluginDeclarationBundle = {
  readonly text: string;
  readonly companions: readonly PluginRuntimeFile[];
};

export type PluginModuleRequest = { readonly pluginFolder: URL; readonly within: string };

export interface PluginRuntimeCompiler {
  scan(request: { readonly text: string }): PluginModuleScan;
  declare(request: PluginModuleRequest): Result<PluginDeclarationBundle, string>;
  bundle(request: PluginModuleRequest & { readonly relativeImports: readonly string[] }):
    Promise<Result<string, string>>;
}
