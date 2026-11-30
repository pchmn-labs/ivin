import { FILE_EXISTS_LIMIT } from "@ivin/contracts/file"
import { Effect, Stream } from "effect"
import { Atom, type AtomRegistry } from "effect/reactivity"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"
import type { CheckedFiles } from "../rules/file-link.ts"

const askedFamily = Atom.family((_key: string) =>
  Atom.make<ReadonlyArray<string>>([]).pipe(Atom.keepAlive),
)

export const askAboutFiles = (
  registry: AtomRegistry.AtomRegistry,
  sessionId: string,
  workingFolder: string,
  paths: ReadonlyArray<string>,
) => {
  const atom = askedFamily(`${sessionId}\n${workingFolder}`)
  const asked = registry.get(atom)
  const fresh = paths.filter((path) => !asked.includes(path))
  if (fresh.length > 0) registry.set(atom, [...asked, ...fresh])
}

// Which of the paths asked about name a file on disk, read again after each batch of changes on
// disk; a path git ignores is not in `file.listFiles`, so only the disk says.
const family = Atom.family((key: string) => {
  const [sessionId = ""] = key.split("\n")
  return serverRuntime.atom((get) => {
    const asked = get(askedFamily(key))
    return Stream.unwrap(
      Effect.gen(function* () {
        // Answers from the same render pass go out as one request.
        yield* Effect.sleep("30 millis")
        if (asked.length === 0) return Stream.empty
        const client = yield* ServerClient
        const paths = asked.slice(-FILE_EXISTS_LIMIT)
        return Stream.merge(Stream.make(undefined), client["file.watch"]({ sessionId })).pipe(
          Stream.buffer({ capacity: 1, strategy: "sliding" }),
          Stream.mapEffect(() => client["file.exists"]({ sessionId, paths })),
          Stream.map((existing): CheckedFiles => ({
            asked: new Set(paths),
            existing: new Set(existing),
          })),
        )
      }),
    )
  })
})

export const checkedFilesOf = (sessionId: string, workingFolder: string) =>
  family(`${sessionId}\n${workingFolder}`)
