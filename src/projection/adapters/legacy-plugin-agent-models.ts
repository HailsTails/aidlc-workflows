import { modelAgentName, resolveModelPolicy, writeCodexAgentSurface, writeMarkdownAgentSurface }
  from "../../../core/tools/aidlc-model-policy.ts";
import { accepted, refused, type Result } from "../../kernel/result.ts";
import { TIERS, type Tier } from "../../workflow-definition/domain/vocabulary.ts";
import type { PluginAgentModels, PluginAgentModelPolicy } from "../application/ports/plugin-agents.ts";

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

const describeFailure = (error: unknown): string => error instanceof Error ? error.message : String(error);

const stripBom = (text: string): string => text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

const readAgentTier = (request: { readonly within: string; readonly text: string }): Result<Tier | null, string> => {
  const frontmatter = stripBom(request.text).match(FRONTMATTER);
  if (!frontmatter) return refused(`${request.within}: agent .md has no YAML frontmatter block.`);
  const authored = frontmatter[1]?.match(/^tier:\s*(\S+)\s*$/m)?.[1];
  if (authored === undefined) return accepted(null);
  const tier = TIERS.find((candidate) => candidate === authored);
  return tier ? accepted(tier) : refused(`${request.within}: invalid agent tier ${JSON.stringify(authored)}.`);
};

const removeKiroDisallowedTools = (request: { readonly within: string; readonly text: string }):
  Result<string, string> => {
  const frontmatter = request.text.match(FRONTMATTER);
  if (!frontmatter?.[1]) return refused(`${request.within}: agent .md has no closed frontmatter block.`);
  const declared = [...frontmatter[1].matchAll(/^disallowedTools:\s*(.*?)\s*$/gm)];
  if (declared.length !== 1 || !/^task$/i.test(declared[0]?.[1]?.trim() ?? "")) {
    return refused(`${request.within}: kiro projection requires exactly one disallowedTools: Task line.`);
  }
  const kept = frontmatter[1].split(/\r?\n/).filter((line) => !/^disallowedTools:/.test(line)).join("\n");
  return accepted(request.text.replace(frontmatter[0], () => `---\n${kept}\n---\n`));
};

const resolveAgentPolicy = (request: PluginAgentModelPolicy & { readonly within: string; readonly tier: Tier }) =>
  resolveModelPolicy(null, modelAgentName(request.within), request.tier, request.flavor, request.cap);

const parseFrontmatterFields = (frontmatter: string): Readonly<Record<string, string>> => frontmatter.split(/\r?\n/)
  .reduce<{ readonly fields: Readonly<Record<string, string>>; readonly current: string | null }>((state, line) => {
    const entry = line.match(/^([A-Za-z_]+):\s*(.*)$/);
    if (entry?.[1] !== undefined) {
      return { fields: { ...state.fields, [entry[1]]: (entry[2] ?? "").replace(/^>\s*$/, "") }, current: entry[1] };
    }
    if (state.current && /^\s+\S/.test(line) && !line.trim().startsWith("-")) {
      return { ...state, fields: { ...state.fields,
        [state.current]: `${state.fields[state.current] ?? ""} ${line.trim()}`.trim() } };
    }
    return state;
  }, { fields: {}, current: null }).fields;

const renderCodexAgentToml = (request: PluginAgentModelPolicy & {
  readonly within: string; readonly text: string; readonly tier: Tier | null;
}): Result<string, string> => {
  const raw = stripBom(request.text);
  const frontmatter = raw.match(FRONTMATTER);
  if (!frontmatter) return refused(`${request.within}: plugin agent has no closed frontmatter block.`);
  const fields = parseFrontmatterFields(frontmatter[1] ?? "");
  const name = fields["name"]?.trim();
  if (!name) return refused(`${request.within}: plugin agent has no name: line.`);
  const description = (fields["description"] ?? "").replace(/\s+/g, " ").trim();
  const instructions = raw.slice(frontmatter[0].length).trim();
  const unresolved = `${description}\n${instructions}`.match(/\{\{[A-Z_]+\}\}/);
  if (unresolved) return refused(`${request.within}: unresolved Codex agent token ${unresolved[0]}.`);
  const surface = `name = ${JSON.stringify(name)}\n` +
    `description = ${JSON.stringify(description)}\n` +
    `developer_instructions = ${JSON.stringify(instructions)}\n`;
  return accepted(writeCodexAgentSurface(surface,
    request.tier === null ? {} : resolveAgentPolicy({ ...request, tier: request.tier })));
};

export const createLegacyPluginAgentModels = (): PluginAgentModels => ({
  placeModel: (request) => {
    const tier = readAgentTier(request);
    if (!tier.ok || tier.value === null) return tier.ok ? accepted({ text: request.text, tier: null }) : tier;
    try {
      const authored = request.flavor === "kiro" ? removeKiroDisallowedTools(request) : accepted(request.text);
      if (!authored.ok) return authored;
      return accepted({ tier: tier.value, text: writeMarkdownAgentSurface(stripBom(authored.value),
        resolveAgentPolicy({ ...request, tier: tier.value }),
        { effortKey: request.flavor === "opencode" ? "variant" : "effort" }) });
    } catch (error) {
      return refused(`${request.within}: ${describeFailure(error)}`);
    }
  },
  writeNativeAgent: (request) => {
    if (request.flavor !== "codex") return accepted(null);
    try {
      const toml = renderCodexAgentToml(request);
      return toml.ok ? accepted({ within: request.within.replace(/\.md$/, ".toml"), text: toml.value }) : toml;
    } catch (error) {
      return refused(`${request.within}: ${describeFailure(error)}`);
    }
  },
});
