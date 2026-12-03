import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

export const getHomeFolderAtom = serverRuntime
  .atom(
    Effect.gen(function* () {
      const client = yield* ServerClient
      const { path } = yield* client["server.getHomeFolder"]()
      return path
    }),
  )
  .pipe(Atom.keepAlive)
