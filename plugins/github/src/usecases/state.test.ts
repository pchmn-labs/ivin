import { expect, test } from "vitest"
import { fakeCtx } from "../test-ctx.ts"
import { dropExpired, fresh, newState } from "./state.ts"

test("dropping expired entries keeps those a read could still return", () => {
  const github = newState(fakeCtx({}).ctx)
  const now = Date.now()
  github.repos.set("/old", { value: null, at: now - 6 * 60_000 })
  github.repos.set("/recent", { value: null, at: now - 60_000 })
  github.statuses.set("old/repo", { value: [], at: now - 10 * 60_000 })
  dropExpired(github, now)
  expect([...github.repos.keys()]).toEqual(["/recent"])
  expect(github.statuses.size).toBe(0)
  expect(fresh(github.repos, "/recent")).toBeNull()
})
