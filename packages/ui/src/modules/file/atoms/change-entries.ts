import { Effect } from "effect"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

export const createFileAtom = serverRuntime.fn<{
  readonly sessionId: string
  readonly path: string
}>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* ServerClient
    return yield* client["file.createFile"](input)
  }),
)

export const createFolderAtom = serverRuntime.fn<{
  readonly sessionId: string
  readonly path: string
}>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* ServerClient
    return yield* client["file.createFolder"](input)
  }),
)

export const moveEntryAtom = serverRuntime.fn<{
  readonly sessionId: string
  readonly from: string
  readonly to: string
}>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* ServerClient
    return yield* client["file.move"](input)
  }),
)

export const copyEntryAtom = serverRuntime.fn<{
  readonly sessionId: string
  readonly from: string
  readonly to: string
}>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* ServerClient
    return yield* client["file.copy"](input)
  }),
)
