export type PluginToken = `{{${string}}}`;

export type PluginTokenValues = Readonly<Record<PluginToken, string>>;

export type PluginTokens = {
  readonly shared: PluginTokenValues;
  readonly byHost: Readonly<Record<string, PluginTokenValues>>;
};

export const NO_PLUGIN_TOKENS: PluginTokens = { shared: {}, byHost: {} };

export const pluginTokensForHost = (request: { readonly tokens: PluginTokens; readonly host: string }):
  PluginTokenValues => ({ ...request.tokens.shared, ...request.tokens.byHost[request.host] });
