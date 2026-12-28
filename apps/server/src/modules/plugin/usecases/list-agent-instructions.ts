import { Effect } from "effect"
import type { PluginInstructions } from "../rules/agent-instructions.ts"
import { readManifest } from "../rules/manifest.ts"
import { BuiltinPlugins } from "./builtin-plugins.ts"
import { PluginBridge } from "./plugin-bridge.ts"
import { sourcedPluginFolders } from "./project-plugins.ts"

// The instructions of the running plugins that offer an agent tool.
export const listAgentInstructions = Effect.gen(function* () {
  const methods = yield* Effect.flatMap(PluginBridge, (bridge) => bridge.listMethods)
  const withTool = new Set(methods.filter(({ agentTool }) => agentTool).map(({ plugin }) => plugin))
  const manifests = [
    ...(yield* sourcedPluginFolders).map(({ folder }) => ({
      manifest: folder.manifest,
      builtin: false,
    })),
    ...((yield* BuiltinPlugins)?.plugins ?? []).map(({ manifest }) => ({
      manifest,
      builtin: true,
    })),
  ]
  const seen = new Set<string>()
  return manifests.flatMap(({ manifest, builtin }): PluginInstructions[] => {
    const reading = readManifest(manifest)
    // The first of an id is the one that runs: a folder replaces the built-in plugin.
    if (reading.kind === "invalid" || seen.has(reading.manifest.id)) return []
    const { id, name, agentInstructions } = reading.manifest
    seen.add(id)
    return agentInstructions === null || !withTool.has(id)
      ? []
      : [{ id, name, builtin, text: agentInstructions }]
  })
})
