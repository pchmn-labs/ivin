import { ReviewCommentRpcs } from "@ivin/contracts/review-comment"
import { SessionRpcs } from "@ivin/contracts/session"
import { Effect, Fiber, Layer, Stream } from "effect"
import { expect, test } from "vitest"
import { reviewCommentHandlers } from "./handlers/review-comment.ts"
import { layerSessionServices, sessionHandlers } from "./handlers/session.ts"
import { newDatabase, testServerFor } from "./test-server.ts"
import { forkWatch } from "./test-waits.ts"

const { withServer } = testServerFor(
  ReviewCommentRpcs.merge(SessionRpcs),
  Layer.mergeAll(reviewCommentHandlers, sessionHandlers),
  layerSessionServices,
)

const fields = (sessionId: string, text = "Rename this") => ({
  sessionId,
  path: "src/a.ts",
  kind: "working" as const,
  quote: [
    { kind: "deleted" as const, text: "const a = 1" },
    { kind: "added" as const, text: "const b = 1" },
  ] as const,
  start: { oldLine: 3, newLine: 3 },
  text,
})

test("an added comment is listed on its session, and only there", async () => {
  const { added, mine, other } = await withServer((client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      const otherSession = yield* client["session.create"]({ projectPath: "/p" })
      const added = yield* client["reviewComment.add"](fields(session.id))
      return {
        added,
        mine: yield* client["reviewComment.list"]({ sessionId: session.id }),
        other: yield* client["reviewComment.list"]({ sessionId: otherSession.id }),
      }
    }),
  )

  expect(added).toMatchObject(fields(added.sessionId))
  expect(mine).toEqual([added])
  expect(other).toEqual([])
})

test("a comment on an unknown session is refused", async () => {
  const error = await withServer((client) =>
    Effect.flip(client["reviewComment.add"](fields("nope"))),
  )

  expect(error).toMatchObject({ _tag: "SessionNotFound", sessionId: "nope" })
})

test("a comment with empty, untrimmed or no quoted text is refused", async () => {
  const errors = await withServer((client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      const added = yield* client["reviewComment.add"](fields(session.id))
      return yield* Effect.all([
        Effect.exit(client["reviewComment.add"](fields(session.id, ""))),
        Effect.exit(client["reviewComment.add"](fields(session.id, " padded "))),
        Effect.exit(
          client["reviewComment.add"]({ ...fields(session.id), quote: [] as unknown as never }),
        ),
        Effect.exit(client["reviewComment.update"]({ id: added.id, text: "" })),
      ])
    }),
  )

  expect(errors.map((exit) => exit._tag)).toEqual(["Failure", "Failure", "Failure", "Failure"])
})

test("updating a comment changes its text and keeps the rest", async () => {
  const { added, updated, listed, missing } = await withServer((client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      const added = yield* client["reviewComment.add"](fields(session.id))
      const updated = yield* client["reviewComment.update"]({ id: added.id, text: "Better" })
      return {
        added,
        updated,
        listed: yield* client["reviewComment.list"]({ sessionId: session.id }),
        missing: yield* Effect.flip(client["reviewComment.update"]({ id: "nope", text: "x" })),
      }
    }),
  )

  expect(updated).toMatchObject({ id: added.id, text: "Better", createdAt: added.createdAt })
  expect(listed).toEqual([updated])
  expect(missing).toMatchObject({ _tag: "ReviewCommentNotFound", id: "nope" })
})

test("removing a comment is idempotent", async () => {
  const listed = await withServer((client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      const added = yield* client["reviewComment.add"](fields(session.id))
      yield* client["reviewComment.add"](fields(session.id, "Other"))
      yield* client["reviewComment.remove"]({ id: added.id })
      yield* client["reviewComment.remove"]({ id: added.id })
      return yield* client["reviewComment.list"]({ sessionId: session.id })
    }),
  )

  expect(listed.map((comment) => comment.text)).toEqual(["Other"])
})

test("clearing removes the session's comments only", async () => {
  const { mine, other } = await withServer((client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      const otherSession = yield* client["session.create"]({ projectPath: "/p" })
      yield* client["reviewComment.add"](fields(session.id))
      yield* client["reviewComment.add"](fields(session.id, "Two"))
      yield* client["reviewComment.add"](fields(otherSession.id))
      yield* client["reviewComment.clear"]({ sessionId: session.id })
      return {
        mine: yield* client["reviewComment.list"]({ sessionId: session.id }),
        other: yield* client["reviewComment.list"]({ sessionId: otherSession.id }),
      }
    }),
  )

  expect(mine).toEqual([])
  expect(other).toHaveLength(1)
})

test("watching a session starts with its comments, then streams its additions, updates, removals and clearing", async () => {
  const changes = await withServer((client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      const other = yield* client["session.create"]({ projectPath: "/p" })
      yield* client["reviewComment.add"](fields(session.id, "before"))
      const watching = yield* forkWatch(
        client["reviewComment.watch"]({ sessionId: session.id }),
        (stream) => stream.pipe(Stream.take(5), Stream.runCollect),
      )
      yield* client["reviewComment.add"](fields(other.id, "elsewhere"))
      const added = yield* client["reviewComment.add"](fields(session.id, "new"))
      yield* client["reviewComment.update"]({ id: added.id, text: "edited" })
      yield* client["reviewComment.remove"]({ id: added.id })
      yield* client["reviewComment.clear"]({ sessionId: session.id })
      return yield* Fiber.join(watching)
    }),
  )

  expect(
    changes.map((change) => (change._tag === "changed" ? change.comment.text : "removed")),
  ).toEqual(["before", "new", "edited", "removed", "removed"])
})

test("deleting a session removes its comments and tells its watchers", async () => {
  const { removed, listed } = await withServer((client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      const added = yield* client["reviewComment.add"](fields(session.id))
      const watching = yield* forkWatch(
        client["reviewComment.watch"]({ sessionId: session.id }),
        (stream) => stream.pipe(Stream.take(2), Stream.runCollect),
      )
      yield* client["session.delete"]({ sessionId: session.id })
      const [, removed] = yield* Fiber.join(watching)
      return {
        removed: removed?._tag === "removed" && removed.id === added.id,
        listed: yield* client["reviewComment.list"]({ sessionId: session.id }),
      }
    }),
  )

  expect(removed).toBe(true)
  expect(listed).toEqual([])
})

test("a comment survives a restart, and an archived session still takes comments", async () => {
  const db = newDatabase()
  const { added } = await withServer(
    (client) =>
      Effect.gen(function* () {
        const session = yield* client["session.create"]({ projectPath: "/p" })
        const added = yield* client["reviewComment.add"](fields(session.id))
        yield* client["session.archive"]({ sessionId: session.id })
        yield* client["reviewComment.add"](fields(session.id, "Archived"))
        return { added }
      }),
    { db },
  )

  const listed = await withServer(
    (client) => client["reviewComment.list"]({ sessionId: added.sessionId }),
    { db },
  )

  expect(listed.map((comment) => comment.text)).toEqual(["Rename this", "Archived"])
  expect(listed[0]).toEqual(added)
})
