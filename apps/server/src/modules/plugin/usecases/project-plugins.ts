import type { ProjectPlugin, ProjectPluginChange, ProjectPlugins } from "@ivin/contracts/plugin"
import { DateTime, Effect } from "effect"
import { readManifest } from "../rules/manifest.ts"
import { changedFiles, unifiedDiff } from "../rules/plugin-diff.ts"
import {
  permissionList,
  projectNameOf,
  projectPluginKey,
  projectPluginsRoot,
} from "../rules/project-plugin-trust.ts"
import { resolveExternalPlugins } from "./external-plugins-resolved.ts"
import { resolveTrust, takenIds } from "./plugin-trust.ts"
import { ProjectPluginLock } from "./project-plugin-lock.ts"
import { PluginProjects } from "./plugin-projects.ts"
import { PluginSwitches } from "./plugin-switches.ts"
import { ProjectPluginTrustStore } from "./project-plugin-trust-store.ts"
import { ProjectPluginUpdates } from "./project-plugin-updates.ts"
import { UserPlugins, type PluginFolder } from "./user-plugins.ts"

export interface ResolvedProjectPlugin {
  readonly key: string
  readonly plugin: ProjectPlugin
  // The hash-named copy whose files run, whatever the state; none when new.
  readonly run: PluginFolder | null
}

export interface RefusedProjectPlugin {
  readonly id: string
  readonly name: string
  readonly reason: string
}

export interface ResolvedProject {
  readonly project: string
  readonly fullTrust: boolean
  readonly plugins: ReadonlyArray<ResolvedProjectPlugin>
  // Folders whose manifest cannot be read: nothing runs, the load reports why.
  readonly unreadable: ReadonlyArray<PluginFolder>
  // Plugins that declare the id of a built-in or user plugin: nothing runs, whatever the trust.
  readonly refused: ReadonlyArray<RefusedProjectPlugin>
  readonly changes: ReadonlyArray<ProjectPluginChange>
}

const resolveProject = (project: string, seenOnAdopt: boolean) =>
  Effect.gen(function* () {
    const plugins = (yield* UserPlugins)!
    const store = (yield* ProjectPluginTrustStore)!
    const updates = yield* ProjectPluginUpdates
    const fullTrust = yield* store.fullTrust(project)
    const resolved: ResolvedProjectPlugin[] = []
    const unreadable: PluginFolder[] = []
    const refused: RefusedProjectPlugin[] = []
    const taken = yield* takenIds(true)
    let adopted = false
    for (const folder of yield* plugins.foldersIn(projectPluginsRoot(project))) {
      const key = projectPluginKey(project, folder.name)
      const reading = readManifest(folder.manifest)
      if (reading.kind === "invalid") {
        unreadable.push({ ...folder, name: key, label: folder.name })
        continue
      }
      const { id, name } = reading.manifest
      // Before trust is decided: full trust adopts a plugin with no permissions without a question.
      const refusal = taken.get(id)
      if (refusal !== undefined) {
        refused.push({ id, name, reason: refusal })
        continue
      }
      const found = yield* resolveTrust({
        plugins,
        folder,
        key,
        manifest: reading.manifest,
        trusted: yield* store.trusted(project, id),
        fullTrust,
      })
      if (found === null) continue
      const { tree, wasTrusted, diffBase, decision } = found
      if (decision.adopt) {
        yield* store.trust(project, id, {
          hash: tree.hash,
          // From the same read as the hash: the folder may have changed since `reading`.
          permissions: permissionList(found.plugin.permissions),
        })
        yield* store.addChange(project, {
          id,
          name,
          hash: tree.hash,
          at: DateTime.toEpochMillis(yield* DateTime.now),
          isNew: !wasTrusted,
          files: changedFiles(diffBase, tree.files),
          diff: unifiedDiff(diffBase, tree.files),
          seen: seenOnAdopt,
        })
        adopted = true
      }
      resolved.push({ key, run: found.run, plugin: found.plugin })
    }
    if (adopted) yield* updates.publish
    return {
      project,
      fullTrust,
      plugins: resolved,
      unreadable,
      refused,
      changes: yield* store.changes(project),
    } satisfies ResolvedProject
  })

const resolveTrusted = (seenOnAdopt: boolean, only?: string) =>
  Effect.gen(function* () {
    const plugins = yield* UserPlugins
    const projects = yield* PluginProjects
    const store = yield* ProjectPluginTrustStore
    const switches = yield* PluginSwitches
    if (plugins === null || projects === null || store === null || switches?.safe === true) {
      return [] as ReadonlyArray<ResolvedProject>
    }
    const trusted = (yield* projects.trusted).filter(
      (project) => only === undefined || project === only,
    )
    return yield* Effect.forEach(trusted, (project) => resolveProject(project, seenOnAdopt))
  })

// The trusted projects' plugins as they stand now; full trust adopts what it covers on the way.
export const resolveProjectPlugins = Effect.gen(function* () {
  return yield* (yield* ProjectPluginLock).exclusive(resolveTrusted(false))
})

// Sets the flag and adopts what waits in one locked step, so a concurrent listing never adopts it as unseen.
export const turnProjectFullTrustOn = (project: string) =>
  Effect.gen(function* () {
    const store = yield* ProjectPluginTrustStore
    yield* (yield* ProjectPluginLock).exclusive(
      Effect.gen(function* () {
        yield* store!.setFullTrust(project, true)
        // What waited was already shown to the user: its change is recorded as seen.
        yield* resolveTrusted(true, project)
      }),
    )
  })

// What a window shows: projects with no plugin and no change are left out.
export const toProjectPlugins = (
  resolved: ReadonlyArray<ResolvedProject>,
  openAs: ReadonlyMap<string, ReadonlyArray<string>> = new Map(),
): ProjectPlugins[] =>
  resolved
    .filter(
      ({ plugins, unreadable, changes }) => plugins.length + unreadable.length + changes.length > 0,
    )
    .map(({ project, fullTrust, plugins, changes }) => ({
      project,
      projectName: projectNameOf(project),
      openAs: openAs.get(project) ?? [],
      fullTrust,
      plugins: plugins.map(({ plugin }) => plugin),
      changes,
    }))

// Every folder that loads, in load order: user plugins first, then external ones, then each trusted project's; a later one with the same id replaces an earlier one.
export const sourcedPluginFolders = Effect.gen(function* () {
  const plugins = yield* UserPlugins
  const switches = yield* PluginSwitches
  if (plugins === null || switches?.safe === true) return []
  const user = yield* plugins.folders
  const resolvedExternal = yield* resolveExternalPlugins
  const external = [
    ...resolvedExternal.unreadable,
    ...resolvedExternal.plugins.flatMap(({ run }) => (run === null ? [] : [run])),
  ]
  const project = (yield* resolveProjectPlugins).flatMap(({ plugins: found, unreadable }) => [
    ...unreadable,
    ...found.flatMap(({ run }) => (run === null ? [] : [run])),
  ])
  const idOf = (folder: PluginFolder) => {
    const reading = readManifest(folder.manifest)
    return reading.kind === "valid" ? reading.manifest.id : null
  }
  const projectFolderOfId = new Map<string, PluginFolder>()
  for (const folder of project) {
    const id = idOf(folder)
    if (id !== null) projectFolderOfId.set(id, folder)
  }
  return [
    ...user
      .filter((folder) => !projectFolderOfId.has(idOf(folder) ?? ""))
      .map((folder) => ({ folder, source: "user" as const })),
    ...external.map((folder) => ({ folder, source: "external" as const })),
    ...project
      .filter((folder) => {
        const id = idOf(folder)
        return id === null || projectFolderOfId.get(id) === folder
      })
      .map((folder) => ({ folder, source: "project" as const })),
  ]
})

export const pluginFolders = sourcedPluginFolders.pipe(
  Effect.map((sourced) => sourced.map(({ folder }) => folder)),
)

// The keys of the trusted projects' plugins with this id, which an external plugin with the same id refuses.
export const projectPluginKeysWithId = (id: string) =>
  Effect.gen(function* () {
    const plugins = yield* UserPlugins
    const projects = yield* PluginProjects
    if (plugins === null || projects === null) return []
    const keys: string[] = []
    for (const project of yield* projects.trusted) {
      for (const folder of yield* plugins.foldersIn(projectPluginsRoot(project))) {
        const reading = readManifest(folder.manifest)
        if (reading.kind === "valid" && reading.manifest.id === id) {
          keys.push(projectPluginKey(project, folder.name))
        }
      }
    }
    return keys
  })
