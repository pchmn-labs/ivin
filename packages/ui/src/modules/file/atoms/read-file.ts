import { FileRpcs } from "@ivin/contracts/file"
import { Effect, Stream } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { isOutsidePath } from "../rules/file-link.ts"
import { folderWatch } from "./watch-folder.ts"

const family = Atom.family((key: string) => {
  const [sessionId = "", folder = "", path = ""] = key.split("\n")
  if (isOutsidePath(path)) {
    return serverRuntime.atom(
      Effect.gen(function* () {
        const client = yield* rpcClient(FileRpcs)
        return yield* client["file.readOutsideFile"]({ sessionId, path })
      }),
    )
  }
  return serverRuntime.atom((get) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const client = yield* rpcClient(FileRpcs)
        const batches = yield* folderWatch(get, sessionId, folder)
        const changes = batches.pipe(Stream.filter((change) => change.paths.includes(path)))
        return Stream.merge(Stream.make(undefined), changes).pipe(
          Stream.buffer({ capacity: 1, strategy: "sliding" }),
          Stream.mapEffect(() => client["file.readFile"]({ sessionId, folder, path })),
        )
      }),
    ),
  )
})

export const fileContentOf = (sessionId: string, workingFolder: string, path: string) =>
  family(`${sessionId}\n${workingFolder}\n${path}`)
