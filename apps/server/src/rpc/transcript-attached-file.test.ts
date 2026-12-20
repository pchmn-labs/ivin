import { MAX_ATTACHED_FILE_BYTES } from "@ivin/contracts/attached-file"
import { SessionRpcs } from "@ivin/contracts/session"
import { TranscriptRpcs } from "@ivin/contracts/transcript"
import { Effect, Exit, Layer } from "effect"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  truncateSync,
  utimesSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"
import { expect, test } from "vitest"
import { layerSessionServices, sessionHandlers } from "./handlers/session.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import { newDatabase, testServerFor } from "./test-server.ts"

const { withServer } = testServerFor(
  SessionRpcs.merge(TranscriptRpcs),
  Layer.mergeAll(sessionHandlers, transcriptHandlers),
  layerSessionServices,
)

const tmp = (prefix: string) => mkdtempSync(join(tmpdir(), prefix))

const run = <A, E>(
  fileFolder: string,
  use: Parameters<typeof withServer<A, E>>[0],
  db = newDatabase(),
) => withServer(use, { db, fileFolder })

test("attaching a file copies it under the session's folder and returns the copy's path and size", async () => {
  const fileFolder = tmp("ivin-files-")
  const source = join(tmp("ivin-source-"), "report.pdf")
  writeFileSync(source, "pdf bytes")

  const { sessionId, attached } = await run(fileFolder, (client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      const attached = yield* client["transcript.attachFile"]({
        sessionId: session.id,
        path: source,
      })
      return { sessionId: session.id, attached }
    }),
  )

  expect(attached.bytes).toBe(9)
  expect(attached.path.startsWith(join(fileFolder, sessionId))).toBe(true)
  expect(basename(attached.path)).toBe("report.pdf")
  expect(readFileSync(attached.path, "utf8")).toBe("pdf bytes")
  expect(readFileSync(source, "utf8")).toBe("pdf bytes")
})

test("a name with a `<` or a line break is copied under a safe name", async () => {
  const source = join(tmp("ivin-source-"), "a<b\nc.txt")
  writeFileSync(source, "x")

  const attached = await run(tmp("ivin-files-"), (client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      return yield* client["transcript.attachFile"]({ sessionId: session.id, path: source })
    }),
  )

  expect(basename(attached.path)).toBe("a_b_c.txt")
})

test("a copy made for a session deleted meanwhile is removed, and only that copy, and the attach fails", async () => {
  const fileFolder = tmp("ivin-files-")
  const source = join(tmp("ivin-source-"), "report.pdf")
  writeFileSync(source, "x")

  const exit = await run(fileFolder, (client) =>
    Effect.exit(client["transcript.attachFile"]({ sessionId: "gone", path: source })),
  )

  expect(Exit.isFailure(exit)).toBe(true)
  const left = join(fileFolder, "gone")
  expect(existsSync(left) ? readdirSync(left) : []).toEqual([])
})

test("a folder, a missing path and a file over the limit are refused with their reason", async () => {
  const source = tmp("ivin-source-")
  const big = join(source, "big.bin")
  writeFileSync(big, "")
  truncateSync(big, MAX_ATTACHED_FILE_BYTES + 1)
  const fileFolder = tmp("ivin-files-")

  const reasons = await run(fileFolder, (client) =>
    Effect.gen(function* () {
      const refuse = (path: string) =>
        client["transcript.attachFile"]({ sessionId: "s1", path }).pipe(
          Effect.flip,
          Effect.map((error) => ({ name: error.name, reason: error.reason })),
        )
      return [yield* refuse(source), yield* refuse(join(source, "missing.txt")), yield* refuse(big)]
    }),
  )

  expect(reasons).toEqual([
    { name: basename(source), reason: "folder" },
    { name: "missing.txt", reason: "unreadable" },
    { name: "big.bin", reason: "size" },
  ])
  expect(existsSync(join(fileFolder, "s1"))).toBe(false)
})

test("a session id that is not a plain folder name is refused", async () => {
  const source = join(tmp("ivin-source-"), "a.txt")
  writeFileSync(source, "x")
  const fileFolder = tmp("ivin-files-")

  const exit = await run(fileFolder, (client) =>
    Effect.exit(client["transcript.attachFile"]({ sessionId: "../escape", path: source })),
  )

  expect(Exit.isFailure(exit)).toBe(true)
  expect(existsSync(join(dirname(fileFolder), "escape"))).toBe(false)
})

test("the space counts the copies, and deleting removes the ones the selection takes", async () => {
  const fileFolder = tmp("ivin-files-")
  const source = join(tmp("ivin-source-"), "a.txt")
  writeFileSync(source, "12345")

  const result = await run(fileFolder, (client) =>
    Effect.gen(function* () {
      const old = yield* client["session.create"]({ projectPath: "/p" })
      const recent = yield* client["session.create"]({ projectPath: "/q" })
      const oldCopy = yield* client["transcript.attachFile"]({ sessionId: old.id, path: source })
      const recentCopy = yield* client["transcript.attachFile"]({
        sessionId: recent.id,
        path: source,
      })
      const longAgo = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000)
      utimesSync(dirname(oldCopy.path), longAgo, longAgo)
      return {
        oldCopy,
        recentCopy,
        total: yield* client["transcript.getImageSpace"]({}),
        older: yield* client["transcript.getImageSpace"]({ olderThanDays: 30 }),
        freed: yield* client["transcript.deleteImages"]({ olderThanDays: 30 }),
        left: yield* client["transcript.getImageSpace"]({}),
        everything: yield* client["transcript.deleteImages"]({}),
        none: yield* client["transcript.getImageSpace"]({}),
      }
    }),
  )

  expect(result.total).toEqual({ images: 0, files: 2, bytes: 10 })
  expect(result.older).toEqual({ images: 0, files: 1, bytes: 5 })
  expect(result.freed).toMatchObject({ images: 0, files: 1, bytes: 5 })
  expect(existsSync(result.oldCopy.path)).toBe(false)
  expect(result.left).toEqual({ images: 0, files: 1, bytes: 5 })
  expect(result.everything).toMatchObject({ files: 1, bytes: 5 })
  expect(existsSync(result.recentCopy.path)).toBe(false)
  expect(result.none).toEqual({ images: 0, files: 0, bytes: 0 })
})

test("deleting a session removes its copies, and a folder of an unknown session is swept at startup", async () => {
  const fileFolder = tmp("ivin-files-")
  mkdirSync(join(fileFolder, "gone", "u1"), { recursive: true })
  writeFileSync(join(fileFolder, "gone", "u1", "a.txt"), "x")
  const source = join(tmp("ivin-source-"), "a.txt")
  writeFileSync(source, "x")

  const attached = await run(fileFolder, (client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      const attached = yield* client["transcript.attachFile"]({
        sessionId: session.id,
        path: source,
      })
      expect(existsSync(attached.path)).toBe(true)
      yield* client["session.delete"]({ sessionId: session.id })
      return attached
    }),
  )

  expect(existsSync(attached.path)).toBe(false)
  expect(existsSync(join(fileFolder, "gone"))).toBe(false)
})
