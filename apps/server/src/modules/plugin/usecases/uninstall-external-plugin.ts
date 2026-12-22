import { PluginNotFound } from "@ivin/contracts/plugin"
import { Effect } from "effect"
import { isPluginId } from "../rules/manifest.ts"
import { externalPluginKey } from "../rules/external-plugin.ts"
import { ExternalPluginTrustStore } from "./external-plugin-trust-store.ts"
import { ExternalPlugins } from "./external-plugins.ts"
import { externalPluginChanges } from "./install-external-plugin.ts"
import { PluginHost } from "./plugin-host.ts"
import { ProjectPluginUpdates } from "./project-plugin-updates.ts"
import { projectPluginKeysWithId } from "./project-plugins.ts"
import { reloadFolders } from "./reload-folders.ts"

// Returns once the window and the plugin host dropped it.
export const uninstallExternalPlugin = (id: string) =>
  Effect.gen(function* () {
    const external = yield* ExternalPlugins
    const store = yield* ExternalPluginTrustStore
    if (!isPluginId(id)) return yield* new PluginNotFound({ id })
    if (external === null || store === null) return yield* new PluginNotFound({ id })
    const folder = (yield* external.folders).find((candidate) => candidate.name === id)
    if (folder === undefined && (yield* external.source(id)) === null) {
      return yield* new PluginNotFound({ id })
    }
    yield* external.remove(id)
    yield* store.forget(id)
    yield* (yield* ProjectPluginUpdates).publish
    const host = yield* PluginHost
    yield* reloadFolders(
      [externalPluginKey(external.root, id), ...(yield* projectPluginKeysWithId(id))],
      // The version running may have a server half the installed files no longer have.
      host !== null,
    )
  }).pipe(externalPluginChanges.withPermits(1))
