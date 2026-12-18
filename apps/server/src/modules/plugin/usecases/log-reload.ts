import { Effect } from "effect"
import { reportPluginFailure } from "./report-plugin-failure.ts"
import { UserPlugins, type PluginFolder } from "./user-plugins.ts"

// What each plugin folder's last check wrote, so a save that changes no error does not list them again.
const lastErrors = new Map<string, string>()

const plural = (count: number) => (count === 1 ? "1 type error" : `${count} type errors`)

// A reload loads the plugin whatever its types say: the errors only go to its log.
export const logReload = (folder: PluginFolder, id: string) =>
  Effect.gen(function* () {
    const plugins = yield* UserPlugins
    if (plugins === null) return
    const checked = yield* plugins.check(folder.path).pipe(
      Effect.map((found) => ({ found })),
      Effect.catchTag("PluginNotChecked", ({ reason }) => Effect.succeed({ reason })),
    )
    if ("reason" in checked) {
      return yield* reportPluginFailure(id, `reload: not type-checked, ${checked.reason}`)
    }
    const errors = checked.found
    const written = errors.join("\n")
    const unchanged = lastErrors.get(folder.path) === written
    lastErrors.set(folder.path, written)
    if (errors.length === 0) return yield* reportPluginFailure(id, "reload: no type error")
    if (unchanged) {
      return yield* reportPluginFailure(id, `reload: the same ${plural(errors.length)}`)
    }
    yield* reportPluginFailure(id, `reload: ${plural(errors.length)}`)
    for (const error of errors) yield* reportPluginFailure(id, `type error: ${error}`)
  })
