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
    }
  }),
)
