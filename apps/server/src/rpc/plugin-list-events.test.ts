import type { HarnessOutput } from "@ivin/contracts/transcript"
import { Effect } from "effect"
import { expect, test, vi } from "vitest"
import { SHORT_TEXT_LIMIT } from "../modules/transcript/rules/shorten-tool-call.ts"
import { withPluginServer } from "./plugin-ctx-server.ts"
import { packageJson, tempDir, writePlugin } from "./plugin-test-server.ts"
import { idle, running, untilSession } from "./test-scripts.ts"
import { until } from "./test-waits.ts"

vi.setConfig({ testTimeout: 60_000 })

const call = (toolCallId: string, name = "Bash"): HarnessOutput => ({
  type: "tool_call",
  toolCallId,
  name,
  input: { command: "ls" },
  raw: null,
})
const result = (toolCallId: string, output: string): HarnessOutput => ({
  type: "tool_result",
  toolCallId,
  output,
  isError: false,
  raw: null,
})

const readerPlugin = () => {
  const home = tempDir("home")
  writePlugin(home, "reader", {
    "package.json": packageJson({ id: "reader", server: "src/server.ts" }),
    "src/server.ts": `export const activate = (ctx) => {
  const seen = new Map()
  const live = []
  const take = (event) => seen.set(event.id, [...(seen.get(event.id) ?? []), event.toolCallId])
  ctx.events.on("transcript.event", { type: "tool_call" }, ({ event }) => {
    live.push({ id: event.id, kind: event.kind })
    take(event)
  })
  ctx.methods.register("catchUp", {}, async ({ sessionId }) => {
    let after = null
    let pages = 0
    do {
      const page = await ctx.transcript.listEvents(sessionId, { type: "tool_call", after, limit: 1 })
      page.events.forEach(take)
      after = page.next
      pages += 1
    } while (after !== null)
    return pages
  })
  ctx.methods.register("seen", {}, () => [...seen.values()])
  ctx.methods.register("live", {}, () => live)
  ctx.methods.register("list", {}, ({ sessionId, ...options }) =>
    ctx.transcript.listEvents(sessionId, options))
  ctx.methods.register("get", {}, ({ id }) => ctx.transcript.getEvent(id))
  ctx.methods.register("refusal", {}, ({ sessionId, ...options }) =>
    ctx.transcript.listEvents(sessionId, options).then(() => null, (error) => error.message))
}`,
  })
  return home
}

type Page = {
  events: { id: string; type: string; kind?: string; output?: string; outputSize?: number }[]
  next: number | null
}

test("a plugin turned on in the middle of a session lists the earlier tool calls page by page, then hears the new ones", async () => {
  const { pages, seen, live, listed, got } = await withPluginServer(
    readerPlugin(),
    (client) =>
      Effect.gen(function* () {
        const active = until(client["plugin.status"](), (all) =>
          all.some((plugin) => plugin.server === "active"),
        )
        const run = (method: string, args: Record<string, string>) =>
          client["plugin.run"]({ method: `reader.${method}`, args })
        const turn = (sessionId: string, messageId: string) =>
          client["session.sendMessage"]({ sessionId, messageId, text: "go" })
        yield* active
        yield* client["plugin.setEnabled"]({ id: "reader", enabled: false })
        const { id } = yield* client["session.create"]({ projectPath: "/p" })
        yield* turn(id, "m1")
        yield* untilSession(client, id, (session) => session.started && session.status === "idle")
        yield* client["plugin.setEnabled"]({ id: "reader", enabled: true })
        yield* active
        const pages = yield* until(
          run("catchUp", { sessionId: id }).pipe(Effect.orElseSucceed(() => null)),
          (value) => value !== null,
        )
        yield* turn(id, "m2")
        const seen = yield* until(
          run("seen", {}),
          (value) => Array.isArray(value) && value.length === 3,
        )
        const live = (yield* run("live", {})) as { id: string; kind: string }[]
        const listed = (yield* run("list", { sessionId: id, type: "tool_call" })) as Page
        const got = (yield* run("get", { id: live[0]!.id })) as { kind: string }
        return { pages, seen, live, listed, got }
      }),
    {
      turns: [
        [running, call("t1"), call("t2"), idle],
        [running, call("t3"), idle],
      ],
    },
  )
  expect(pages).toBe(2)
  expect(seen).toEqual([["t1"], ["t2"], ["t3"]])
  const last = listed.events.at(-1)!
  expect(last.kind).toBeTypeOf("string")
  expect(live).toEqual([{ id: last.id, kind: last.kind }])
  expect(got.kind).toBe(last.kind)
})

test("listed events are shortened, a limit over 100 gives 100, an archived session is read, and a session that does not exist is refused", async () => {
  const output = "x".repeat(SHORT_TEXT_LIMIT + 10)
  const seen = await withPluginServer(
    readerPlugin(),
    (client) =>
      Effect.gen(function* () {
        yield* until(client["plugin.status"](), (all) =>
          all.some((plugin) => plugin.server === "active"),
        )
        const run = (method: string, args: Record<string, string | number>) =>
          client["plugin.run"]({ method: `reader.${method}`, args })
        const { id } = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m1", text: "go" })
        yield* untilSession(client, id, (session) => session.started && session.status === "idle")
        yield* client["session.archive"]({ sessionId: id })
        const page = (yield* run("list", { sessionId: id, type: "tool_result" })) as Page
        return {
          page,
          whole: (yield* run("get", { id: page.events[0]!.id })) as { output: string },
          full: (yield* run("list", { sessionId: id, type: "tool_call", limit: 500 })) as Page,
          none: yield* run("list", { sessionId: id, type: "error" }),
          unknown: yield* run("refusal", { sessionId: "nope" }),
          badLimit: yield* run("refusal", { sessionId: id, limit: 0 }),
        }
      }),
    {
      turns: [
        [
          running,
          ...Array.from({ length: 101 }, (_, i) => call(`t${i}`)),
          result("t0", output),
          idle,
        ],
      ],
    },
  )
  expect(seen.page.events).toHaveLength(1)
  expect(seen.page.events[0]!.output).toHaveLength(SHORT_TEXT_LIMIT)
  expect(seen.page.events[0]!.outputSize).toBe(output.length)
  expect(seen.whole.output).toBe(output)
  expect(seen.full.events).toHaveLength(100)
  expect(seen.full.next).not.toBeNull()
  expect(seen.none).toEqual({ events: [], next: null })
  expect(seen.unknown).toContain('No session "nope".')
  expect(seen.badLimit).toContain("limit must be a whole number above 0")
})
