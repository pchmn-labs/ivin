import {
  PluginNotFound,
  PluginNotInstalled,
  type ExternalPluginUpdate,
} from "@ivin/contracts/plugin"
import { Effect } from "effect"
import { isPluginId } from "../rules/manifest.ts"
import { externalPluginKey, isCommitRef } from "../rules/external-plugin.ts"
import { ExternalPlugins } from "./external-plugins.ts"
import { externalPluginChanges, fetchedManifest, fetchFailed } from "./install-external-plugin.ts"
import { ProjectPluginUpdates } from "./project-plugin-updates.ts"
import { reloadFolders } from "./reload-folders.ts"

// Fetches the recorded source again and replaces the files; the trusted version keeps running until the user trusts these.
export const updateExternalPlugin = (id: string) =>
  Effect.gen(function* () {
    const external = yield* ExternalPlugins
    if (!isPluginId(id)) return yield* new PluginNotFound({ id })
    const source = external === null ? null : yield* external.source(id)
    if (external === null || source === null) return yield* new PluginNotFound({ id })
    if (isCommitRef(source.ref)) {
      return { id, outcome: "pinned", commit: source.commit } satisfies ExternalPluginUpdate
    }
    const fetched = yield* external.fetch(source).pipe(Effect.mapError(fetchFailed(source.url)))
    const where = source.path === null ? source.url : `${source.path} in ${source.url}`
    yield* Effect.gen(function* () {
      const manifest = yield* fetchedManifest(fetched, where)
      if (manifest.id !== id) {
        return yield* new PluginNotInstalled({
          problem: "idChanged",
          id: manifest.id,
          reason: `The plugin at ${where} now has the id ${manifest.id}. Uninstall ${id}, then install it again.`,
        })
      }
    }).pipe(Effect.tapError(() => external.discard(fetched)))
    yield* external.place(id, fetched, { ...source, commit: fetched.commit })
    yield* (yield* ProjectPluginUpdates).publish
    yield* reloadFolders([externalPluginKey(external.root, id)], false)
    return {
      id,
      outcome: fetched.commit === source.commit ? "unchanged" : "updated",
      commit: fetched.commit,
    } satisfies ExternalPluginUpdate
  }).pipe(externalPluginChanges.withPermits(1))
