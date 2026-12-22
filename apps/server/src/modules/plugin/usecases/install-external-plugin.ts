import { PluginNotInstalled } from "@ivin/contracts/plugin"
import { Effect, Semaphore } from "effect"
import { repositoryPath } from "../rules/external-plugin.ts"
import { readManifest } from "../rules/manifest.ts"
import { BuiltinPlugins } from "./builtin-plugins.ts"
import { ExternalPluginTrustStore } from "./external-plugin-trust-store.ts"
import { ExternalPlugins, type FetchedPlugin, type FetchRequest } from "./external-plugins.ts"
import { ProjectPluginUpdates } from "./project-plugin-updates.ts"
import { projectPluginKeysWithId } from "./project-plugins.ts"
import { reloadFolders } from "./reload-folders.ts"
import { UserPlugins } from "./user-plugins.ts"

// Installs and updates each read the folders then replace one, so two at once could take one id twice.
export const externalPluginChanges = Semaphore.makeUnsafe(1)

const declaredId = (manifest: string | null) => {
  const reading = readManifest(manifest)
  return reading.kind === "valid" ? reading.manifest.id : null
}

export const fetchFailed =
  (url: string) =>
  ({ reason }: { readonly reason: string }) =>
    new PluginNotInstalled({ reason: `Could not fetch ${url}: ${reason}` })

// The fetched plugin's manifest, or why it cannot be installed; the fetched files are dropped on failure.
export const fetchedManifest = (fetched: FetchedPlugin, where: string) =>
  Effect.gen(function* () {
    if (fetched.manifest === null) {
      return yield* new PluginNotInstalled({
        reason: `${where} has no package.json, so it holds no ivin plugin.`,
      })
    }
    const reading = readManifest(fetched.manifest)
    if (reading.kind === "invalid") {
      return yield* new PluginNotInstalled({
        reason: `The package.json of ${where} is not an ivin plugin manifest: ${reading.reason}`,
      })
    }
    return reading.manifest
  })

const takenBy = (id: string) =>
  Effect.gen(function* () {
    const builtins = (yield* BuiltinPlugins)?.plugins ?? []
    if (builtins.some((plugin) => declaredId(plugin.manifest) === id)) {
      return `ivin ships a built-in plugin with the id ${id}.`
    }
    const user = yield* UserPlugins
    const folder = (user === null ? [] : yield* user.folders).find(
      (candidate) => declaredId(candidate.manifest) === id,
    )
    if (folder !== undefined) {
      return `The plugin in ${folder.path} has the id ${id}. Remove it or change its id first.`
    }
    const external = yield* ExternalPlugins
    const installed = (external === null ? [] : yield* external.folders).some(
      (candidate) => candidate.name === id || declaredId(candidate.manifest) === id,
    )
    if (installed) {
      return `An external plugin with the id ${id} is already installed: update it with ivin plugin update ${id}, or uninstall it first.`
    }
    return null
  })

export const installExternalPlugin = (request: {
  readonly url: string
  readonly path?: string | undefined
  readonly ref?: string | undefined
}) =>
  Effect.gen(function* () {
    const external = yield* ExternalPlugins
    const store = yield* ExternalPluginTrustStore
    if (external === null || store === null || (yield* UserPlugins) === null) {
      return yield* new PluginNotInstalled({ reason: "This ivin runs without a plugins folder." })
    }
    const url = request.url.trim()
    const ref = request.ref?.trim() || null
    const path = request.path === undefined ? "" : repositoryPath(request.path)
    if (path === null) {
      return yield* new PluginNotInstalled({
        reason: `--path ${request.path} leads out of the repository.`,
      })
    }
    // git reads a ref that starts with a dash as an option, such as `--upload-pack=<command>`.
    if (ref?.startsWith("-") === true) {
      return yield* new PluginNotInstalled({
        reason: `--ref ${ref} is not a branch, tag or commit id.`,
      })
    }
    const fetch: FetchRequest = { url, path: path === "" ? null : path, ref }
    const fetched = yield* external.fetch(fetch).pipe(Effect.mapError(fetchFailed(url)))
    const where = fetch.path === null ? url : `${fetch.path} in ${url}`
    const manifest = yield* Effect.gen(function* () {
      const read = yield* fetchedManifest(fetched, where)
      const taken = yield* takenBy(read.id)
      if (taken !== null) return yield* new PluginNotInstalled({ reason: taken })
      return read
    }).pipe(Effect.tapError(() => external.discard(fetched)))
    yield* external.place(manifest.id, fetched, { ...fetch, commit: fetched.commit })
    // A trust left from an earlier install of this id is not the user's answer about this one.
    yield* store.forget(manifest.id)
    yield* (yield* ProjectPluginUpdates).publish
    yield* reloadFolders(yield* projectPluginKeysWithId(manifest.id), false)
    return { id: manifest.id, name: manifest.name, commit: fetched.commit }
  }).pipe(externalPluginChanges.withPermits(1))
