import { Effect, Stream } from "effect"
import { listBuiltinPlugins } from "./list-builtin-plugins.ts"
import { PluginReloads, builtinKeyId } from "./plugin-reloads.ts"

export const watchBuiltinPlugins = Stream.unwrap(
  Effect.gen(function* () {
    // Subscribed before the first listing, so a switch in between is not missed.
    const requests = yield* (yield* PluginReloads).subscribe
    return Stream.fromEffect(listBuiltinPlugins).pipe(
      Stream.concat(
        requests.pipe(
          Stream.filter(({ folder }) => builtinKeyId(folder) !== null),
          Stream.mapEffect(() => listBuiltinPlugins),
        ),
      ),
    )
  }),
)
