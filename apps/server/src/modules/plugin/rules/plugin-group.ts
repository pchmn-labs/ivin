import type { PluginGroup, PluginSource } from "@ivin/contracts/plugin"

export const PLUGIN_GROUPS: ReadonlyArray<PluginGroup> = ["builtin", "shared"]

export const groupOfSource = (source: PluginSource): PluginGroup =>
  source === "builtin" ? "builtin" : "shared"
