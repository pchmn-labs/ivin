import { PluginContentChanged, PluginNotFound } from "@ivin/contracts/plugin"
import { Effect } from "effect"
import { externalPluginKey } from "../rules/external-plugin.ts"
import { readManifest } from "../rules/manifest.ts"
import { permissionList } from "../rules/project-plugin-trust.ts"
import { ExternalPluginTrustStore } from "./external-plugin-trust-store.ts"
import { ExternalPlugins } from "./external-plugins.ts"
import { externalPluginChanges } from "./install-external-plugin.ts"
import { PluginHost } from "./plugin-host.ts"
import { ProjectPluginUpdates } from "./project-plugin-updates.ts"
import { reloadFolders } from "./reload-folders.ts"
import { UserPlugins } from "./user-plugins.ts"

// Never trusts a version other than the one the user was shown: `hash` came from `plugin.externalPlugins`.
export const trustExternalPlugin = (id: string, hash: string) =>
  Effect.gen(function* () {
    const plugins = yield* UserPlugins
    const external = yield* ExternalPlugins
    const store = yield* ExternalPluginTrustStore
    if (plugins === null || external === null || store === null) {
      return yield* new PluginNotFound({ id })
    }
    const folder = (yield* external.folders).find((candidate) => candidate.name === id)
    if (folder === undefined) return yield* new PluginNotFound({ id })
    // Under the permit, so an uninstall or a reinstall cannot clear the trust before it is written.
    const manifest = yield* Effect.gen(function* () {
      // Trust follows what was copied and hashed, never a second read of the live folder.
      const kept = yield* plugins.keepTrusted(hash, folder.path)
      if (kept === null) return yield* new PluginContentChanged({ id })
      const copy = yield* plugins.readTree(kept)
      const reading = readManifest(copy?.files.get("package.json")?.text ?? null)
      if (reading.kind === "invalid" || reading.manifest.id !== id) {
        return yield* new PluginContentChanged({ id })
      }
      const stillInstalled = (yield* external.folders).some((candidate) => candidate.name === id)
      if (!stillInstalled) return yield* new PluginNotFound({ id })
      yield* store.trust(id, { hash, permissions: permissionList(reading.manifest.permissions) })
      return reading.manifest
    }).pipe(externalPluginChanges.withPermits(1))
    yield* (yield* ProjectPluginUpdates).publish
    const host = yield* PluginHost
    yield* reloadFolders(
      [externalPluginKey(external.root, folder.name)],
      host !== null && manifest.server !== null,
    )
  })
