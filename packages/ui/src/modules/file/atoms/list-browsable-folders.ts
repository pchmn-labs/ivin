import { FileRpcs } from "@ivin/contracts/file"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const browsableFoldersOf = Atom.family((sessionId: string) =>
  serverRuntime.atom(
    Effect.gen(function* () {
      const client = yield* rpcClient(FileRpcs)
      return yield* client["file.listBrowsableFolders"]({ sessionId })
    }),
  ),
)
