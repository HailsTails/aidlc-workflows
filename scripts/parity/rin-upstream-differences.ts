import type { UpstreamDifferences } from "./domain/upstream-differences.ts";

const KIRO_HOSTS = ["kiro", "kiro-ide"];

export const RIN_UPSTREAM_DIFFERENCES: UpstreamDifferences = {
  relocations: [{
    reason: "Kiro plugin content installs under .kiro/aidlc-plugins/aidlc-rin/ on foundation, at the tree root in the fork",
    groups: KIRO_HOSTS,
    emitted: ".kiro/aidlc-plugins/aidlc-rin/",
    recorded: "",
  }],
  explained: [
    {
      reason: "Agents render with foundation core's model tiers and knowledge preflight wording",
      changes: ["changed"],
      within: ["agents/*.md", "agents/*.toml", "aidlc/agents/*.md"],
    },
    {
      reason: "The plugin compose hook is foundation's compose template",
      changes: ["changed"],
      within: ["hooks/compose.ts"],
    },
    {
      reason: "Cursor and Kiro IDE wire the compose hook with foundation's dual launcher",
      groups: ["cursor", "kiro-ide"],
      changes: ["changed"],
      within: ["hooks/hooks.json", ".kiro/hooks/aidlc-rin-compose.json", "hooks/aidlc-plugin-compose.ts"],
    },
    {
      reason: "Foundation scopes declare keywords, and rin-unit opts out with an empty list",
      changes: ["changed"],
      within: ["scopes/rin-unit.md"],
    },
    {
      reason: "Hook registrations are plugin hooks, which land with bucket B",
      changes: ["removed"],
      within: ["contributions/hook-registrations.json"],
    },
    {
      reason: "Foundation projections carry the plugin's own .aidlc-plugin/plugin.json",
      changes: ["added"],
      within: [".aidlc-plugin/plugin.json"],
    },
    {
      reason: "Foundation lists plugins in the shared marketplace catalogue, not one per plugin",
      changes: ["removed"],
      within: ["*/marketplace.json", ".agents/plugins/marketplace.json"],
    },
  ],
};
