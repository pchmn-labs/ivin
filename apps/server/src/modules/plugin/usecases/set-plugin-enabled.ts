import {
  PluginNotFound,
  PluginProjectsFixed,
  PluginProjectsInSafeMode,
} from "@ivin/contracts/plugin"
import { ProjectNotFound } from "@ivin/contracts/project"
import { Effect, Semaphore } from "effect"
import { readManifest } from "../rules/manifest.ts"
import { BuiltinPlugins } from "./builtin-plugins.ts"
import { PluginHost } from "./plugin-host.ts"
import { builtinKey } from "./plugin-reloads.ts"
import { PluginProjects } from "./plugin-projects.ts"
import { PluginSwitches, type PluginSwitchesService } from "./plugin-switches.ts"
import { projectPluginIds } from "./plugins-only-in.ts"
import { ProjectPluginUpdates } from "./project-plugin-updates.ts"
import { pluginFolders } from "./project-plugins.ts"
import { reloadFolders } from "./reload-folders.ts"

// Whether the plugin ends up on somewhere, after the pick changes for one project.
const setEnabledIn = (
  switches: PluginSwitchesService,
  id: string,
  enabled: boolean,
  project: string,
) =>
  Effect.gen(function* () {
    const off = (yield* switches.disabled).has(id)
    const pick = (yield* switches.picks).get(id) ?? null
    if (enabled) {
      if (off) yield* switches.setPick(id, [project])
      else if (pick !== null) yield* switches.setPick(id, [...pick, project])
      return true
    }
    if (off) return false
    const known = (yield* PluginProjects)?.known ?? Effect.succeed([])
    const left = (pick ?? (yield* known)).filter((path) => path !== project)
    if (left.length === 0) return false
    yield* switches.setPick(id, left)
    return true
  })

// Each change reads the files then writes them, so two at once would lose one.
const changing = Semaphore.makeUnsafe(1)

// Turns a plugin off or on, built-in, user or project, in every project or in one: the window and the server half follow.
export const setPluginEnabled = (id: string, enabled: boolean, project?: string) =>
  Effect.gen(function* () {
    const switches = yield* PluginSwitches
    const host = yield* PluginHost
    // Nothing but built-in plugins is listed in safe mode, yet the user disables the culprit from there.
    if (switches?.safe === true) {
      if (project !== undefined) return yield* new PluginProjectsInSafeMode({ id })
      return yield* switches.setEnabled(id, enabled)
    }
    const folders = (yield* pluginFolders).filter((folder) => {
      const reading = readManifest(folder.manifest)
      return reading.kind === "valid" && reading.manifest.id === id
    })
    const builtin = ((yield* BuiltinPlugins)?.plugins ?? []).find((plugin) => {
      const reading = readManifest(plugin.manifest)
      return reading.kind === "valid" && reading.manifest.id === id
    })
    if (switches === null || (folders.length === 0 && builtin === undefined)) {
      return yield* new PluginNotFound({ id })
    }
    if (project !== undefined && (yield* projectPluginIds).has(id)) {
      return yield* new PluginProjectsFixed({ id })
    }
    const known = (yield* PluginProjects)?.known ?? Effect.succeed([])
    if (project !== undefined && !(yield* known).includes(project)) {
      return yield* new ProjectNotFound({ path: project })
    }
    const [wasOn, isOn] = yield* changing.withPermits(1)(
      Effect.gen(function* () {
        const before = !(yield* switches.disabled).has(id)
        // Each write order keeps the plugin restricted, or off, if the second write fails.
        if (project === undefined) {
          if (enabled) yield* switches.setPick(id, null)
          yield* switches.setEnabled(id, enabled)
        } else {
          const on = yield* setEnabledIn(switches, id, enabled, project)
          if (on !== before) yield* switches.setEnabled(id, on)
          if (!on) yield* switches.setPick(id, null)
        }
        return [before, !(yield* switches.disabled).has(id)] as const
      }),
    )
    // Turned on or off everywhere, it reloads even unchanged: an earlier try may have stopped before its reload.
    if (isOn !== wasOn || project === undefined) {
      const hasServerHalf =
        builtin?.server != null ||
        folders.some((folder) => {
          const reading = readManifest(folder.manifest)
          return reading.kind === "valid" && reading.manifest.server !== null
        })
      yield* reloadFolders(
        [
          ...folders.map((folder) => folder.name),
          ...(builtin === undefined ? [] : [builtinKey(id)]),
        ],
        host !== null && hasServerHalf,
      )
    }
    yield* (yield* ProjectPluginUpdates).publish
  })
