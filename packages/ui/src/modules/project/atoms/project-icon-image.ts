import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

const family = Atom.family((key: string) =>
  serverRuntime.atom(
    Effect.gen(function* () {
      const client = yield* ServerClient
      return yield* client["project.getIconImage"]({ path: key.slice(key.indexOf("\n") + 1) })
    }),
  ),
)

// The image's data URL; `version` is in the key so a new image is fetched and an old one is not read again.
export const projectIconImageOf = (path: string, version: number) => family(`${version}\n${path}`)
