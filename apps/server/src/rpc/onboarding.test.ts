import { Effect } from "effect"
import { expect, test } from "vitest"
import { newDatabase, withServer } from "./test-server.ts"

test("the onboarding is due on a new database, and no longer once finished, after a restart too", async () => {
  const db = newDatabase()
  const before = await withServer(
    (client) =>
      Effect.gen(function* () {
        const first = yield* client["onboarding.get"]()
        yield* client["onboarding.finish"]()
        yield* client["onboarding.finish"]()
        return first
      }),
    { db },
  )
  const after = await withServer((client) => client["onboarding.get"](), { db })

  expect(before.due).toBe(true)
  expect(after.due).toBe(false)
})

test("the onboarding is not due once a project was opened, even after it was closed", async () => {
  const state = await withServer((client) =>
    Effect.gen(function* () {
      yield* client["project.open"]({ path: "/a/ivin" })
      yield* client["project.close"]({ path: "/a/ivin" })
      return yield* client["onboarding.get"]()
    }),
  )

  expect(state.due).toBe(false)
})
