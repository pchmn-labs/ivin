import { ServerRpcs } from "@ivin/contracts/server"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const getHomeFolderAtom = serverRuntime
  .atom(
    Effect.gen(function* () {
      const client = yield* rpcClient(ServerRpcs)
      const { path } = yield* client["server.getHomeFolder"]()
      return path
    }),
  )
  .pipe(Atom.keepAlive)
