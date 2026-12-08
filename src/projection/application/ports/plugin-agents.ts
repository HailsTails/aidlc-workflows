import type { Result } from "../../../kernel/result.ts";
import type { Tier } from "../../../workflow-definition/domain/vocabulary.ts";
import type { TierFlavor } from "../../domain/tier-flavor.ts";

export type PluginAgentModelPolicy = {
  readonly flavor: TierFlavor;
  readonly cap: Tier | null;
};

export type PlacedPluginAgent = {
  readonly text: string;
  readonly tier: Tier | null;
};

export type NativePluginAgent = {
  readonly within: string;
  readonly text: string;
};

export interface PluginAgentModels {
  placeModel(request: PluginAgentModelPolicy & { readonly within: string; readonly text: string }):
    Result<PlacedPluginAgent, string>;
  writeNativeAgent(request: PluginAgentModelPolicy & {
    readonly within: string; readonly text: string; readonly tier: Tier | null;
  }): Result<NativePluginAgent | null, string>;
}
