import { FileRpcs, type FileListed } from "@ivin/contracts/file"
import { Effect, Stream } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { folderWatch } from "./watch-folder.ts"

const sameList = (a: FileListed, b: FileListed) =>
  a.truncated === b.truncated &&
  a.paths.length === b.paths.length &&
  a.paths.every((path, index) => path === b.paths[index])

// The working folder's listed files, read again after each batch of changes on disk.
const family = Atom.family((key: string) => {
  const [sessionId = "", folder = ""] = key.split("\n")
  return serverRuntime.atom((get) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const client = yield* rpcClient(FileRpcs)
        let held: FileListed | null = null
        const batches = yield* folderWatch(get, sessionId, folder)
        return Stream.merge(Stream.make(undefined), batches).pipe(
          Stream.buffer({ capacity: 1, strategy: "sliding" }),
          Stream.mapEffect(() =>
            client["file.listFiles"]({
              sessionId,
              folder,
              ...(held?.generation !== undefined && { generation: held.generation }),
            }).pipe(
              Effect.flatMap((answer) => {
                if (answer._tag === "listed") return Effect.succeed(answer)
                return held === null
                  ? Effect.die("file.listFiles answered unchanged to a call without a generation")
                  : Effect.succeed(held)
              }),
              Effect.tap((answer) => Effect.sync(() => (held = answer))),
            ),
          ),
          // Most changes edit a file without adding one; a new list would re-render every answer.
          Stream.changesWith(sameList),
          Stream.map(({ paths, truncated }) => ({ paths: new Set(paths), truncated })),
        )
      }),
    ),
  )
})

export const listedFilesOf = (sessionId: string, workingFolder: string) =>
  family(`${sessionId}\n${workingFolder}`)
