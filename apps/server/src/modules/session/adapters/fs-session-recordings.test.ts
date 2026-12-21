import { mkdtempSync, readFileSync, readdirSync, utimesSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { expect, test } from "vitest"
import { SessionRecordings, type SessionRecordingsService } from "../usecases/session-recordings.ts"
import { layerFsSessionRecordings } from "./fs-session-recordings.ts"

const withRecordings = <A>(
  use: (recordings: SessionRecordingsService, folder: string) => Effect.Effect<A>,
  limits = { fileBytes: 1000, folderBytes: 1000, flushMs: 10 },
) => {
  const folder = mkdtempSync(join(tmpdir(), "ivin-recordings-"))
  return Effect.runPromise(
    Effect.flatMap(SessionRecordings, (recordings) => use(recordings, folder)).pipe(
      Effect.provide(layerFsSessionRecordings(folder, limits)),
      Effect.scoped,
    ),
  )
}

test("a session's lines land in its file, in order", async () => {
  const text = await withRecordings((recordings) =>
    Effect.gen(function* () {
      recordings.append("s1", '{"a":1}')
      recordings.append("s1", '{"a":2}')
      const path = yield* recordings.find("s1")
      return readFileSync(path!, "utf8")
    }),
  )

  expect(text).toBe('{"a":1}\n{"a":2}\n')
})

test("a file past its limit keeps its last lines and stays under the limit", async () => {
  const lines = await withRecordings(
    (recordings) =>
      Effect.gen(function* () {
        for (let index = 0; index < 50; index++) {
          recordings.append("s1", `line ${String(index).padStart(2, "0")}`)
          yield* recordings.find("s1")
        }
        return readFileSync((yield* recordings.find("s1"))!, "utf8")
          .trim()
          .split("\n")
      }),
    { fileBytes: 100, folderBytes: 10_000, flushMs: 10 },
  )

  expect(lines.length).toBeLessThan(13)
  expect(lines.at(-1)).toBe("line 49")
})

test("prune deletes the least recently written files past the folder's limit, and remove deletes one", async () => {
  const left = await withRecordings((recordings, folder) =>
    Effect.gen(function* () {
      for (const [name, age] of [
        ["old", 300],
        ["mid", 200],
        ["new", 100],
      ] as const) {
        const path = join(folder, `${name}.jsonl`)
        writeFileSync(path, "x".repeat(400))
        const at = Date.now() / 1000 - age
        utimesSync(path, at, at)
      }
      yield* recordings.prune
      const afterPrune = readdirSync(folder).sort()
      yield* recordings.remove("new")
      return { afterPrune, afterRemove: readdirSync(folder) }
    }),
  )

  expect(left.afterPrune).toEqual(["mid.jsonl", "new.jsonl"])
  expect(left.afterRemove).toEqual(["mid.jsonl"])
})

test("writing past a tenth of the folder's limit prunes the folder without waiting for a run", async () => {
  const left = await withRecordings(
    (recordings, folder) =>
      Effect.gen(function* () {
        const old = join(folder, "old.jsonl")
        writeFileSync(old, "x".repeat(900))
        const at = Date.now() / 1000 - 300
        utimesSync(old, at, at)
        recordings.append("s1", "y".repeat(150))
        yield* recordings.find("s1")
        return readdirSync(folder)
      }),
    { fileBytes: 1000, folderBytes: 1000, flushMs: 10 },
  )

  expect(left).toEqual(["s1.jsonl"])
})

test("a session with no recording is found as null", async () => {
  expect(await withRecordings((recordings) => recordings.find("none"))).toBeNull()
})
