import { Effect, Layer } from "effect"
import { realpath } from "node:fs/promises"
import { projectPluginsRoot } from "../modules/plugin/rules/project-plugin-trust.ts"
import { PluginProjects } from "../modules/plugin/usecases/plugin-projects.ts"
import { UserPlugins } from "../modules/plugin/usecases/user-plugins.ts"
import { folderHoldingProject, isWorkspaceFile } from "../modules/project/rules/workspace-file.ts"
import { ProjectStore } from "../modules/project/usecases/project-store.ts"
import { projectTrusted } from "../modules/project/usecases/project-trusted.ts"
import { ProjectTrust } from "../modules/project/usecases/project-trust.ts"

export const layerPluginProjects = Layer.effect(PluginProjects)(
  Effect.gen(function* () {
    const store = yield* ProjectStore
    const trust = yield* ProjectTrust
    return {
      // A trusted workspace's plugins sit next to its file, unless that folder is a trusted folder already.
      trusted: Effect.gen(function* () {
        const folders = yield* store.trustedProjects
        const workspaces: string[] = []
        // Two workspace files in one folder share its plugins: the first one open lists them.
        const holders = new Set<string>()
        const userPluginsRoot = (yield* UserPlugins)?.root ?? null
        for (const { path } of (yield* store.listOpen).projects) {
          if (!isWorkspaceFile(path)) continue
          const holder = yield* Effect.promise(() =>
            realpath(folderHoldingProject(path)).catch(() => folderHoldingProject(path)),
          )
          // A workspace in the home folder would list the user's own plugins as its project's.
          if (
            folders.includes(holder) ||
            holders.has(holder) ||
            projectPluginsRoot(path) === userPluginsRoot ||
            `${holder}/.ivin/plugins` === userPluginsRoot
          ) {
            continue
          }
          const trusted = yield* projectTrusted(path).pipe(
            Effect.provideService(ProjectTrust, trust),
            Effect.provideService(ProjectStore, store),
          )
          if (!trusted) continue
          holders.add(holder)
          workspaces.push(path)
        }
        return [...folders, ...workspaces]
      }),
      openAs: Effect.gen(function* () {
        const trusted = new Set(yield* store.trustedProjects)
        const byTrusted = new Map<string, string[]>()
        for (const { path } of (yield* store.listOpen).projects) {
          const real = yield* Effect.promise(() => realpath(path).catch(() => path))
          if (!trusted.has(real) || real === path) continue
          byTrusted.set(real, [...(byTrusted.get(real) ?? []), path])
        }
        return byTrusted
      }),
      holders: Effect.gen(function* () {
        const real = (path: string) => Effect.promise(() => realpath(path).catch(() => path))
        const byKey = new Map<string, string[]>()
        const add = (key: string, project: string) => {
          const projects = byKey.get(key) ?? []
          if (!projects.includes(project)) byKey.set(key, [...projects, project])
        }
        const workspacesByHolder = new Map<string, string[]>()
        for (const { path, folders } of (yield* store.listOpen).projects) {
          // A trusted folder is stored by its real path or by the path it was opened as.
          const folderKeys = isWorkspaceFile(path)
            ? [folderHoldingProject(path), ...folders]
            : [path]
          if (isWorkspaceFile(path)) {
            const holder = yield* real(folderHoldingProject(path))
            workspacesByHolder.set(holder, [...(workspacesByHolder.get(holder) ?? []), path])
          }
          for (const folder of folderKeys) {
            add(folder, path)
            add(yield* real(folder), path)
          }
        }
        // The first workspace open lists the plugins next to its file for every workspace in that folder.
        for (const workspaces of workspacesByHolder.values()) {
          for (const workspace of workspaces) {
            for (const other of workspaces) add(workspace, other)
          }
        }
        return byKey
      }),
      known: store.listKnown,
      changes: store.changes,
    }
  }),
)
