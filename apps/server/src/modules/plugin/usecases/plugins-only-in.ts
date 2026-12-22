import type { PluginOnlyIn } from "@ivin/contracts/plugin"
import { Effect, Stream } from "effect"
import { PluginProjects } from "./plugin-projects.ts"
import { pickedProjects, PluginSwitches } from "./plugin-switches.ts"
import { ProjectPluginUpdates } from "./project-plugin-updates.ts"
import { resolveProjectPlugins } from "./project-plugins.ts"
import { UserPlugins } from "./user-plugins.ts"

// The project plugins each server has run: one whose projects all closed keeps running until a reload.
const everShipped = new WeakMap<object, Set<string>>()

// A project plugin is on in the open projects that hold its folder; a user or built-in one in the projects the user picked.
export const pluginsOnlyIn = Effect.gen(function* () {
  const projects = yield* PluginProjects
  const safe = (yield* PluginSwitches)?.safe === true
  const shipped = new Map<string, string[]>()
  if (projects !== null && (yield* UserPlugins) !== null && !safe) {
    const holders = yield* projects.holders
    for (const { project, plugins } of yield* resolveProjectPlugins) {
      for (const { plugin } of plugins) {
        const known = shipped.get(plugin.id) ?? []
        const added = (holders.get(project) ?? []).filter((path) => !known.includes(path))
        shipped.set(plugin.id, [...known, ...added])
      }
    }
    const ever = everShipped.get(projects) ?? new Set<string>()
    everShipped.set(projects, ever)
    for (const id of shipped.keys()) ever.add(id)
    const picked = yield* pickedProjects
    for (const id of ever) {
      if (!shipped.has(id) && !picked.has(id)) shipped.set(id, [])
    }
  }
  const onlyIn: PluginOnlyIn[] = [...shipped].map(([id, paths]) => ({ id, projects: paths }))
  for (const [id, paths] of yield* pickedProjects) {
    if (!shipped.has(id)) onlyIn.push({ id, projects: paths })
  }
  return onlyIn.toSorted((a, b) => a.id.localeCompare(b.id))
})

export const projectPluginIds = Effect.gen(function* () {
  if ((yield* UserPlugins) === null || (yield* PluginSwitches)?.safe === true) {
    return new Set<string>()
  }
  return new Set(
    (yield* resolveProjectPlugins).flatMap(({ plugins }) => plugins.map(({ plugin }) => plugin.id)),
  )
})

export const watchPluginsOnlyIn = Stream.unwrap(
  Effect.gen(function* () {
    const updates = yield* (yield* ProjectPluginUpdates).subscribe
    return Stream.fromEffect(pluginsOnlyIn).pipe(
      Stream.concat(updates.pipe(Stream.mapEffect(() => pluginsOnlyIn))),
      Stream.changesWith((a, b) => JSON.stringify(a) === JSON.stringify(b)),
    )
  }),
)
