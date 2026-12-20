import type { ExternalPlugin } from "@ivin/contracts/plugin"
import { Effect } from "effect"
import { externalPluginKey } from "../rules/external-plugin.ts"
import { readManifest } from "../rules/manifest.ts"
import { ExternalPluginTrustStore } from "./external-plugin-trust-store.ts"
import { ExternalPlugins } from "./external-plugins.ts"
import { resolveTrust, takenIds } from "./plugin-trust.ts"
import { PluginSwitches } from "./plugin-switches.ts"
import type { RefusedProjectPlugin } from "./project-plugins.ts"
import { UserPlugins, type PluginFolder } from "./user-plugins.ts"

export interface ResolvedExternal {
  readonly plugins: ReadonlyArray<{
    readonly plugin: ExternalPlugin
    readonly run: PluginFolder | null
  }>
  // Folders whose manifest cannot be read: nothing runs, the load reports why.
  readonly unreadable: ReadonlyArray<PluginFolder>
  // Plugins that declare the id of a built-in or user plugin: nothing runs, whatever the trust.
  readonly refused: ReadonlyArray<RefusedProjectPlugin>
}

const none: ResolvedExternal = { plugins: [], unreadable: [], refused: [] }

// The external plugins as they stand now: each runs only the version the user trusted.
export const resolveExternalPlugins = Effect.gen(function* () {
  const plugins = yield* UserPlugins
  const external = yield* ExternalPlugins
  const store = yield* ExternalPluginTrustStore
  const switches = yield* PluginSwitches
  if (plugins === null || external === null || store === null || switches?.safe === true) {
    return none
  }
  const taken = yield* takenIds(false)
  const resolved: Array<ResolvedExternal["plugins"][number]> = []
  const unreadable: PluginFolder[] = []
  const refused: RefusedProjectPlugin[] = []
  for (const folder of yield* external.folders) {
    const key = externalPluginKey(external.root, folder.name)
    const reading = readManifest(folder.manifest)
    if (reading.kind === "invalid") {
      unreadable.push({ ...folder, name: key, label: folder.name })
      continue
    }
    const { id, name } = reading.manifest
    const refusal = taken.get(id)
    if (refusal !== undefined) {
      refused.push({ id, name, reason: refusal })
      continue
    }
    const source = yield* external.source(folder.name)
    if (source === null) continue
    const found = yield* resolveTrust({
      plugins,
      folder,
      key,
      manifest: reading.manifest,
      trusted: yield* store.trusted(id),
      fullTrust: false,
    })
    if (found === null) continue
    resolved.push({ run: found.run, plugin: { ...found.plugin, source } })
  }
  return { plugins: resolved, unreadable, refused } satisfies ResolvedExternal
})
