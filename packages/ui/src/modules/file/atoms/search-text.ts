import { FileRpcs, type TextSearchQuery } from "@ivin/contracts/file"
import type { TextSearchFile } from "@ivin/plugin-api/ui"
import { Effect, Stream } from "effect"
import { Atom } from "effect/reactivity"
import { matchesOn } from "../../../core/components/text-search-results/line-parts.ts"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export interface TextSearchState {
  readonly files: ReadonlyArray<TextSearchFile>
  readonly count: number
  readonly limited: boolean
  readonly done: boolean
}

const NOTHING_YET: TextSearchState = { files: [], count: 0, limited: false, done: false }

// Unmounting a key stops its search on the server.
const family = Atom.family((key: string) => {
  const [sessionId = "", folder = "", , query = "{}"] = key.split("\n")
  return serverRuntime.atom(
    Stream.unwrap(
      Effect.gen(function* () {
        const client = yield* rpcClient(FileRpcs)
        return client["file.searchText"]({
          sessionId,
          folder,
          query: JSON.parse(query) as TextSearchQuery,
        }).pipe(
          Stream.scan(
            // One array per search, grown in place: copying it for each batch of results is quadratic.
            (): TextSearchState => ({ ...NOTHING_YET, files: [] }),
            (found, progress): TextSearchState => {
              if (progress.kind === "done")
                return { ...found, limited: progress.limited, done: true }
              const count = progress.files.reduce(
                (sum, file) => sum + file.lines.reduce((lines, line) => lines + matchesOn(line), 0),
                0,
              )
              const files = found.files as Array<TextSearchFile>
              for (const file of progress.files) files.push(file)
              return { ...found, count: found.count + count }
            },
          ),
        )
      }),
    ),
  )
})

// `run` starts the same search again.
export const searchTextOf = (
  sessionId: string,
  workingFolder: string,
  run: number,
  query: TextSearchQuery,
) => family([sessionId, workingFolder, run, JSON.stringify(query)].join("\n"))
