import type { PluginTokenValues } from "../../workflow-definition/domain/plugin-tokens.ts";
import { renameRulesFolder } from "./rules-folder.ts";
import { bindTemplateTokens } from "./token-binding.ts";
import type { ChannelTokens } from "./template-token.ts";

export type PluginDocumentHost = {
  readonly directory: string;
  readonly rulesFolder: string | null;
  readonly commands: ChannelTokens;
};

export const bindPluginDocument = (request: {
  readonly text: string;
  readonly host: PluginDocumentHost;
  readonly pluginTokens: PluginTokenValues;
}): string => {
  const bound = bindTemplateTokens({ text: request.text, tokens: { ...request.host.commands,
    ["HARNESS_DIR"]: request.host.directory, ["SKILL_INVOKE"]: null, ["OPTION_LETTERS"]: null },
  selected: ["HARNESS_DIR", "INVOKE", "TOOL_PREFIX", "TRUSTED_NAMESPACE"] });
  const renamed = renameRulesFolder({ text: bound, harnessDir: request.host.directory,
    rulesFolder: request.host.rulesFolder });
  return Object.entries(request.pluginTokens).reduce(
    (current, [token, value]) => current.replaceAll(token, value), renamed);
};

export const isPluginAgentDocument = (within: string): boolean =>
  /(?:^|\/)agents\/[^/]+-agent\.md$/.test(within) && !/(?:^|\/)contributions\//.test(within);
