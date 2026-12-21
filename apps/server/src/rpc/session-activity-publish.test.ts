import { SessionRpcs } from "@ivin/contracts/session"
import type { HarnessOutput } from "@ivin/contracts/transcript"
import { Effect, Fiber, Stream } from "effect"
import { TestClock } from "effect/testing"
import { expect, test } from "vitest"
import { layerSessionServices, sessionHandlers } from "./handlers/session.ts"
import { idle, running, said, send, typesOf, untilSession } from "./test-scripts.ts"
import { newDatabase, testServerFor } from "./test-server.ts"
import { forkWatch } from "./test-waits.ts"

const { makeClient, serverLayer } = testServerFor(
  SessionRpcs,
  sessionHandlers,
  layerSessionServices,
)

const SAYINGS = 20
const turn: readonly HarnessOutput[] = [
  running,
  ...Array.from({ length: SAYINGS }, (_, i) => said(`part ${i}`)),
  idle,
]

test("a burst of events that only move the last activity is published once, after the window", async () => {
  const db = newDatabase()
  const result = await Effect.runPromise(
    makeClient().pipe(
      Effect.flatMap((client) =>
        Effect.gen(function* () {
          const session = yield* client["session.create"]({ projectPath: "/p" })
          let changes = 0
          const watching = yield* forkWatch(
            client["session.watch"]({ projectPath: "/p" }),
            (stream) =>
              stream.pipe(
                Stream.runForEach(() =>
                  Effect.sync(() => {
                    changes += 1
                  }),
                ),
              ),
          )
          yield* send(client, session.id, "m1")
          yield* untilSession(client, session.id, (s) => s.status === "idle")
          // Watch updates reach the client through real I/O, after the publish.
          const settled = Effect.gen(function* () {
            let seen = -1
            while (seen !== changes) {
              seen = changes
              yield* Effect.promise(() => new Promise((resolve) => setTimeout(resolve, 100)))
            }
            return seen
          })
          const types = typesOf(db, session.id)
          const duringTurn = yield* settled
          yield* TestClock.adjust("2 seconds")
          const afterWindow = yield* settled
          yield* Fiber.interrupt(watching)
          return { types, duringTurn, afterWindow }
        }),
      ),
      Effect.provide(serverLayer({ db, turns: [turn], scripted: { reportSession: true } })),
      Effect.provide(TestClock.layer()),
      Effect.scoped,
    ),
  )

  expect(result.types.filter((type) => type === "assistant_text")).toHaveLength(SAYINGS)
  expect(result.duringTurn).toBeLessThan(SAYINGS)
  expect(result.afterWindow).toBe(result.duringTurn + 1)
})
