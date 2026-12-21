import { FileRpcs, FILE_EXISTS_LIMIT } from "@ivin/contracts/file"
import { Effect, Stream } from "effect"
import { Atom, type AtomRegistry } from "effect/reactivity"
import { makeKeyedValues } from "@ivin/state/keyed-values"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { folderWatch } from "./watch-folder.ts"
import { sameCheckedFiles, type CheckedFiles } from "../rules/file-link.ts"

const askedPaths = makeKeyedValues<ReadonlyArray<string>>([])

export const askAboutFiles = (
  registry: AtomRegistry.AtomRegistry,
  sessionId: string,
  workingFolder: string,
  paths: ReadonlyArray<string>,
) => {
  const atom = askedPaths.of(`${sessionId}\n${workingFolder}`)
  const asked = registry.get(atom)
  const fresh = paths.filter((path) => !asked.includes(path))
  if (fresh.length > 0) registry.set(atom, [...asked, ...fresh].slice(-FILE_EXISTS_LIMIT))
}

const family = Atom.family((key: string) => {
  const [sessionId = "", folder = ""] = key.split("\n")
  const asked = askedPaths.of(key)
  return serverRuntime.atom((get) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const client = yield* rpcClient(FileRpcs)
        // New paths ask again on the open watch; answers from the same render pass go out as one request.
        const batches = yield* folderWatch(get, sessionId, folder)
        return Stream.merge(get.stream(asked).pipe(Stream.debounce("100 millis")), batches).pipe(
          Stream.map(() => get.once(asked)),
          Stream.filter((paths) => paths.length > 0),
          Stream.buffer({ capacity: 1, strategy: "sliding" }),
          Stream.mapEffect((paths) =>
            client["file.exists"]({ sessionId, folder, paths }).pipe(
              Effect.map((existing): CheckedFiles => ({
                asked: new Set(paths),
                existing: new Set(existing.filter((e) => e.kind === "file").map((e) => e.path)),
                folders: new Set(existing.filter((e) => e.kind === "folder").map((e) => e.path)),
              })),
            ),
          ),
          // A disk change that moves no asked path in or out must not hand readers a new value.
          Stream.changesWith(sameCheckedFiles),
        )
      }),
    ),
  )
})

export const checkedFilesOf = (sessionId: string, workingFolder: string) =>
  family(`${sessionId}\n${workingFolder}`)

export const dropCheckedFilesOfAtom = Atom.writable(
  () => undefined,
  (ctx, sessionId: string) => ctx.set(askedPaths.drop, (key) => key.startsWith(`${sessionId}\n`)),
)
