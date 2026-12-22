import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { fakeCtx, type Start } from "../test-ctx.ts"
import { runQuery } from "./run-query.ts"
import { newState } from "./state.ts"

const QUERY = "{ viewer { login } }"
const API = "gh api -i graphql"
const BOB = "gh auth token --hostname github.com --user bob"

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
})
afterEach(() => {
  vi.useRealTimers()
})

const answer = (body: object, remaining = 4000, reset = 0) =>
  `HTTP/2.0 200 OK\nX-Ratelimit-Remaining: ${remaining}\nX-Ratelimit-Reset: ${reset}\n\n${JSON.stringify(body)}`

const setUp = (replies: NonNullable<Start["replies"]> = []) => {
  const fake = fakeCtx({
    storage: { "account:/shop": { login: "bob" }, "account:/blog": { login: null } },
    replies: [[BOB, "tok-bob\n"], ...replies],
  })
  const github = newState(fake.ctx)
  const queries = () => fake.calls.filter(({ args }) => args[0] === "api")
  return { ...fake, github, queries }
}

test("a query runs as the project's account and returns its data", async () => {
  const { github, queries } = setUp([[API, answer({ data: { viewer: { login: "bob" } } })]])
  const variables = { path: "@/etc/hosts", first: 5 }
  expect(await runQuery(github, { projectPath: "/shop", query: QUERY, variables })).toEqual({
    viewer: { login: "bob" },
  })
  const { env, input } = queries()[0]!.options!
  expect(env).toEqual({ GH_TOKEN: "tok-bob" })
  expect(JSON.parse(input!)).toEqual({ query: QUERY, variables })
})

test("a mutation is refused without running gh", async () => {
  const { github, calls } = setUp()
  await expect(
    runQuery(github, { projectPath: "/shop", query: `${QUERY} mutation { a }` }),
  ).rejects.toMatchObject({ code: "not_a_query" })
  expect(calls).toEqual([])
})

test("GraphQL's errors come with what GitHub answered", async () => {
  const body = {
    data: { repository: null },
    errors: [{ type: "NOT_FOUND", path: ["repository"], message: "Could not resolve to a Repo" }],
  }
  const { github } = setUp([[API, { exitCode: 1, stdout: answer(body), stderr: "gh: Could not" }]])
  await expect(runQuery(github, { projectPath: "/shop", query: QUERY })).rejects.toMatchObject({
    code: "graphql_errors",
    message: "GitHub refused the query: Could not resolve to a Repo",
    details: body,
  })
})

test("a missing gh and a signed-out account say so, and never run as another account", async () => {
  const missing = setUp([[BOB, new Error("spawn gh ENOENT")]])
  await expect(runQuery(missing.github, { projectPath: "/shop", query: QUERY })).rejects.toThrow(
    "gh is not installed",
  )

  const signedOut = setUp([[BOB, { exitCode: 1, stderr: "no oauth token found" }]])
  await expect(runQuery(signedOut.github, { projectPath: "/shop", query: QUERY })).rejects.toThrow(
    "gh is not logged in as bob",
  )
  expect(signedOut.queries()).toEqual([])

  const active = setUp([[API, { exitCode: 4, stderr: "please run: gh auth login" }]])
  await expect(runQuery(active.github, { projectPath: "/blog", query: QUERY })).rejects.toThrow(
    "gh is not logged in. Run gh auth login.",
  )
})

test("the query that spends the last point returns its data, and the next fails until the reset", async () => {
  const reset = Math.floor(Date.now() / 1000) + 600
  const { github, queries } = setUp([[API, answer({ data: { a: 1 } }, 0, reset)]])
  const ask = (projectPath: string) => runQuery(github, { projectPath, query: QUERY })
  expect(await ask("/shop")).toEqual({ a: 1 })
  await expect(ask("/shop")).rejects.toMatchObject({
    code: "rate_limited",
    details: { until: reset * 1000 },
  })
  expect(await ask("/blog")).toEqual({ a: 1 })
  expect(queries()).toHaveLength(2)
  vi.setSystemTime(reset * 1000)
  expect(await ask("/shop")).toEqual({ a: 1 })
})

test("a rate limit GitHub answers with fails the query with the time it ends", async () => {
  const reset = Math.floor(Date.now() / 1000) + 600
  const body = { errors: [{ type: "RATE_LIMIT", message: "API rate limit already exceeded" }] }
  const { github } = setUp([[API, { exitCode: 1, stdout: answer(body, 0, reset) }]])
  await expect(runQuery(github, { projectPath: "/shop", query: QUERY })).rejects.toMatchObject({
    code: "rate_limited",
    details: { until: reset * 1000 },
  })
})

test("an account that is also gh's active one shares its pause with the projects that name none, until gh switches", async () => {
  const active = "gh auth token --hostname github.com"
  const reset = Math.floor(Date.now() / 1000) + 600
  const { github, reply, queries } = setUp([
    [active, "tok-bob\n"],
    [BOB, "tok-bob\n"],
    [API, answer({ data: { a: 1 } }, 0, reset)],
  ])
  const ask = (projectPath: string) => runQuery(github, { projectPath, query: QUERY })
  await ask("/shop")
  await expect(ask("/blog")).rejects.toMatchObject({ code: "rate_limited" })
  reply(active, "tok-eve\n")
  expect(await ask("/blog")).toEqual({ a: 1 })
  expect(queries().at(-1)!.options?.env).toEqual({ GH_TOKEN: "tok-eve" })
})
