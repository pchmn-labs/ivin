import { PluginNotInstalled } from "@ivin/contracts/plugin"
import { Effect, Semaphore } from "effect"
import { repositoryPath } from "../rules/external-plugin.ts"
import { readManifest } from "../rules/manifest.ts"
import { BuiltinPlugins } from "./builtin-plugins.ts"
import { ExternalPluginTrustStore } from "./external-plugin-trust-store.ts"
import {
  ExternalPlugins,
  type FetchedPlugin,
  type FetchRequest,
  type PluginNotFetched,
} from "./external-plugins.ts"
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
  ({ problem, reason }: PluginNotFetched) =>
    new PluginNotInstalled({
      problem,
      reason: `Could not fetch ${url}: ${reason}`,
      ...(problem === "notFetched" && { gitOutput: reason }),
    })

// The fetched plugin's manifest, or why it cannot be installed; the fetched files are dropped on failure.
export const fetchedManifest = (fetched: FetchedPlugin, where: string) =>
  Effect.gen(function* () {
    if (fetched.manifest === null) {
      return yield* new PluginNotInstalled({
        problem: "noPlugin",
        reason: `${where} has no package.json, so it holds no ivin plugin.`,
      })
    }
    const reading = readManifest(fetched.manifest)
    if (reading.kind === "invalid") {
      return yield* new PluginNotInstalled({
        problem: "badManifest",
        reason: `The package.json of ${where} is not an ivin plugin manifest: ${reading.reason}`,
      })
    }
    return reading.manifest
  })

const takenBy = (id: string) =>
  Effect.gen(function* () {
    const builtins = (yield* BuiltinPlugins)?.plugins ?? []
    if (builtins.some((plugin) => declaredId(plugin.manifest) === id)) {
      return {
        problem: "idOfBuiltin",
        reason: `ivin ships a built-in plugin with the id ${id}.`,
      } as const
    }
    const user = yield* UserPlugins
    const folder = (user === null ? [] : yield* user.folders).find(
      (candidate) => declaredId(candidate.manifest) === id,
    )
    if (folder !== undefined) {
      return {
        problem: "idOfUserPlugin",
        reason: `The plugin in ${folder.path} has the id ${id}. Remove it or change its id first.`,
      } as const
    }
    const external = yield* ExternalPlugins
    const installed = (external === null ? [] : yield* external.folders).some(
      (candidate) => candidate.name === id || declaredId(candidate.manifest) === id,
    )
    if (installed) {
      return {
        problem: "idInstalled",
        reason: `An external plugin with the id ${id} is already installed: update it with ivin plugin update ${id}, or uninstall it first.`,
      } as const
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
      return yield* new PluginNotInstalled({
        problem: "noPluginsFolder",
        reason: "This ivin runs without a plugins folder.",
      })
    }
    const url = request.url.trim()
    const ref = request.ref?.trim() || null
    const path = request.path === undefined ? "" : repositoryPath(request.path)
    if (path === null) {
      return yield* new PluginNotInstalled({
        problem: "noFolder",
        reason: `--path ${request.path} leads out of the repository.`,
      })
    }
    // git reads a ref that starts with a dash as an option, such as `--upload-pack=<command>`.
    if (ref?.startsWith("-") === true) {
      return yield* new PluginNotInstalled({
        problem: "badRef",
        reason: `--ref ${ref} is not a branch, tag or commit id.`,
      })
    }
    const fetch: FetchRequest = { url, path: path === "" ? null : path, ref }
    const fetched = yield* external.fetch(fetch).pipe(Effect.mapError(fetchFailed(url)))
    const where = fetch.path === null ? url : `${fetch.path} in ${url}`
    const manifest = yield* Effect.gen(function* () {
      const read = yield* fetchedManifest(fetched, where)
      const taken = yield* takenBy(read.id)
      if (taken !== null) {
        return yield* new PluginNotInstalled({ ...taken, id: read.id })
      }
      return read
    }).pipe(Effect.tapError(() => external.discard(fetched)))
    yield* external.place(manifest.id, fetched, { ...fetch, commit: fetched.commit })
    // A trust left from an earlier install of this id is not the user's answer about this one.
    yield* store.forget(manifest.id)
    yield* (yield* ProjectPluginUpdates).publish
    yield* reloadFolders(yield* projectPluginKeysWithId(manifest.id), false)
    return { id: manifest.id, name: manifest.name, commit: fetched.commit }
  }).pipe(externalPluginChanges.withPermits(1))
