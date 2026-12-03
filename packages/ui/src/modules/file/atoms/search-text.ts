import type { TextSearchQuery } from "@ivin/contracts/file"
import type { TextSearchFile } from "@ivin/plugin-api/ui"
import { Effect, Stream } from "effect"
import { Atom } from "effect/reactivity"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

export interface TextSearchProgress {
  readonly files: ReadonlyArray<TextSearchFile>
  readonly count: number
  readonly limited: boolean
  readonly done: boolean
}

const NOTHING_YET: TextSearchProgress = { files: [], count: 0, limited: false, done: false }

// Unmounting a key stops its search on the server.
const family = Atom.family((key: string) => {
  const [sessionId = "", , , query = "{}"] = key.split("\n")
  return serverRuntime.atom(
    Stream.unwrap(
      Effect.gen(function* () {
        const client = yield* ServerClient
        return client["file.searchText"]({
          sessionId,
          query: JSON.parse(query) as TextSearchQuery,
        }).pipe(
          Stream.scan(
            (): TextSearchProgress => NOTHING_YET,
            (found, progress): TextSearchProgress => {
              if (progress.kind === "done")
                return { ...found, limited: progress.limited, done: true }
              const count = progress.files.reduce(
                (sum, file) =>
                  sum + file.lines.reduce((lines, line) => lines + line.matches.length, 0),
                0,
              )
              return {
                ...found,
                files: [...found.files, ...progress.files],
                count: found.count + count,
              }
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
