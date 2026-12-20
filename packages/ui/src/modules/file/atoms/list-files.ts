import { FileRpcs } from "@ivin/contracts/file"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const listFilesOf = Atom.family((_key: string) =>
  serverRuntime.fn<{ readonly sessionId: string; readonly folder?: string }>()(
    Effect.fnUntraced(function* ({ sessionId, folder }) {
      const client = yield* rpcClient(FileRpcs)
      const listed = yield* client["file.listFiles"]({
        sessionId,
        ...(folder !== undefined && { folder }),
      })
      // Only a call that sends a generation can be answered "unchanged".
      if (listed._tag === "unchanged") return yield* Effect.die("file.listFiles answered unchanged")
      return listed
    }),
  ),
)

export const listFilesKey = (sessionId: string, folder = "") => `${sessionId}\n${folder}`
