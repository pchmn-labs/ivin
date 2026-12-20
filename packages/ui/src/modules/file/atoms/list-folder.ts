import { FileRpcs } from "@ivin/contracts/file"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

// One atom per folder, so listing several folders at once gives each its own result.
export const listFolderOf = Atom.family((_folder: string) =>
  serverRuntime.fn<{
    readonly sessionId: string
    readonly path: string
    readonly folder?: string
  }>()(
    Effect.fnUntraced(function* ({ sessionId, path, folder }) {
      const client = yield* rpcClient(FileRpcs)
      return yield* client["file.listFolder"]({
        sessionId,
        path,
        ...(folder !== undefined && { folder }),
      })
    }),
  ),
)

export const folderKey = (sessionId: string, path: string, folder = "") =>
  `${sessionId}\n${path}\n${folder}`
