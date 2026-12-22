import { Effect, Stream } from "effect"
import { describeMethods } from "./describe-methods.ts"
import { PluginProjects } from "./plugin-projects.ts"
import { ProjectPluginUpdates } from "./project-plugin-updates.ts"
import { resolveProjectPlugins, toProjectPlugins } from "./project-plugins.ts"

// The snapshot now, then one more after each trust change, edit, toggle or seen mark.
export const watchProjectPlugins = Stream.unwrap(
  Effect.gen(function* () {
    const updates = yield* (yield* ProjectPluginUpdates).subscribe
    const projects = yield* PluginProjects
    const snapshot = Effect.gen(function* () {
      const openAs =
        projects === null ? new Map<string, ReadonlyArray<string>>() : yield* projects.openAs
      return yield* Effect.forEach(
        toProjectPlugins(yield* resolveProjectPlugins, openAs),
        (project) =>
          describeMethods(project.plugins, ({ permissions }) => permissions.methods).pipe(
            Effect.map((plugins) => ({ ...project, plugins })),
          ),
      )
    })
    return Stream.fromEffect(snapshot).pipe(
      Stream.concat(updates.pipe(Stream.mapEffect(() => snapshot))),
    )
  }),
)
