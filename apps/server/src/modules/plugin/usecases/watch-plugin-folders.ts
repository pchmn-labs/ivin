import { Effect, Fiber, Stream } from "effect"
import { projectPluginKey, projectPluginsRoot } from "../rules/project-plugin-trust.ts"
import { externalPluginKey } from "../rules/external-plugin.ts"
import { ExternalPlugins } from "./external-plugins.ts"
import { ProjectPluginUpdates } from "./project-plugin-updates.ts"
import { PluginProjects } from "./plugin-projects.ts"
import { PluginSwitches } from "./plugin-switches.ts"
import { requestReload } from "./request-reload.ts"
import { UserPlugins } from "./user-plugins.ts"

// Reloads a plugin each time its folder changes, until the scope closes.
export const watchPluginFolders = Effect.gen(function* () {
  const plugins = yield* UserPlugins
  if (plugins === null) return
  const projects = yield* PluginProjects
  const external = yield* ExternalPlugins
  const switches = yield* PluginSwitches
  const updates = yield* ProjectPluginUpdates
  const watched = new Map<string, Fiber.Fiber<void>>()
  const watchProjects = Effect.gen(function* () {
    if (projects === null || switches?.safe === true) return
    let started = true
    const sync = Effect.gen(function* () {
      const holders = yield* projects.holders
      const open = new Set(
        (yield* projects.trusted).filter((project) => (holders.get(project)?.length ?? 0) > 0),
      )
      for (const [project, fiber] of watched) {
        if (open.has(project)) continue
        yield* Fiber.interrupt(fiber)
        watched.delete(project)
      }
      for (const project of open) {
        if (watched.has(project)) continue
        // The window listed the plugins before this project was opened or trusted.
        if (!started) {
          for (const folder of yield* plugins.foldersIn(projectPluginsRoot(project))) {
            yield* requestReload(projectPluginKey(project, folder.name))
          }
          yield* updates.publish
        }
        watched.set(
          project,
          yield* Effect.forkScoped(
            plugins.projectChanges(project).pipe(
              Stream.map((folderName) => projectPluginKey(project, folderName)),
              Stream.mapEffect(requestReload, { concurrency: "unbounded" }),
              Stream.runDrain,
            ),
          ),
        )
      }
      started = false
    })
    yield* Stream.make(undefined).pipe(
      Stream.concat(projects.changes),
      Stream.runForEach(() => sync),
    )
  })
  yield* Effect.all(
    [
      plugins.changes.pipe(
        Stream.mapEffect(requestReload, { concurrency: "unbounded" }),
        Stream.runDrain,
      ),
      watchProjects,
      external === null || switches?.safe === true
        ? Effect.void
        : external.changes.pipe(
            Stream.map((folderName) => externalPluginKey(external.root, folderName)),
            Stream.mapEffect(requestReload, { concurrency: "unbounded" }),
            Stream.runDrain,
          ),
    ],
    { concurrency: "unbounded", discard: true },
  )
}).pipe(Effect.scoped)
