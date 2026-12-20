import { Effect, Stream } from "effect"
import { resolveExternalPlugins } from "./external-plugins-resolved.ts"
import { ProjectPluginUpdates } from "./project-plugin-updates.ts"

// The snapshot now, then one more after each install, update, trust or edit.
export const watchExternalPlugins = Stream.unwrap(
  Effect.gen(function* () {
    const updates = yield* (yield* ProjectPluginUpdates).subscribe
    const snapshot = Effect.map(resolveExternalPlugins, ({ plugins }) =>
      plugins.map(({ plugin }) => plugin),
    )
    return Stream.fromEffect(snapshot).pipe(
      Stream.concat(updates.pipe(Stream.mapEffect(() => snapshot))),
    )
  }),
)
