import { expect, test } from "vitest"
import { makePluginContext } from "./plugin-context.ts"

test("the context's signal is aborted when the plugin is disposed, and its disposers run last in, first out", () => {
  const { ctx, register, dispose } = makePluginContext()
  const order: string[] = []
  register(() => order.push("first"))
  register(() => order.push("second"))
  ctx.signal.addEventListener("abort", () => order.push("aborted"))
  expect(ctx.signal.aborted).toBe(false)

  const failures = dispose()

  expect(ctx.signal.aborted).toBe(true)
  expect(order).toEqual(["aborted", "second", "first"])
  expect(failures).toEqual([])
})

test("a disposer that throws is reported and does not stop the others", () => {
  const { register, dispose } = makePluginContext()
  const ran: string[] = []
  register(() => ran.push("kept"))
  register(() => {
    throw new Error("boom")
  })

  expect(dispose().map((error) => (error as Error).message)).toEqual(["boom"])
  expect(ran).toEqual(["kept"])
})

test("disposing twice runs the disposers once", () => {
  const { register, dispose } = makePluginContext()
  let runs = 0
  register(() => runs++)
  dispose()
  dispose()
  expect(runs).toBe(1)
})

test("a server command id with no dot is registered and run under the plugin's id, a dotted one as given", async () => {
  const announced: unknown[] = []
  const { ctx, dispatch } = makePluginContext(
    (method, args) => {
      announced.push({ method, args })
      return Promise.resolve(null)
    },
    "",
    "copilot",
  )
  ctx.commands.register("status", () => "short")
  ctx.commands.register("copilot.refresh", () => "full")

  expect(announced).toEqual([
    { method: "commands.register", args: { command: "copilot.status", description: null } },
    { method: "commands.register", args: { command: "copilot.refresh", description: null } },
  ])
  expect(await dispatch("command", { command: "copilot.status", args: null })).toBe("short")
  expect(await dispatch("command", { command: "copilot.refresh", args: null })).toBe("full")

  await ctx.commands.run("status")
  await ctx.commands.run("github.refresh")
  expect(announced.slice(2)).toEqual([
    { method: "commands.run", args: { command: "copilot.status", args: null } },
    { method: "commands.run", args: { command: "github.refresh", args: null } },
  ])
})

const eventContext = () => {
  const calls: Array<{ method: string; args: unknown }> = []
  const context = makePluginContext((method, args) => {
    calls.push({ method, args })
    return Promise.resolve(null)
  })
  const send = (name: string, event: object) =>
    context.dispatch("event", { name, event: event as never })
  return { ...context, calls, send }
}

test("a stopped handler receives nothing more, the event's others still do, and the last one stopped unsubscribes", async () => {
  const { ctx, calls, send } = eventContext()
  const seen: string[] = []
  const stopFirst = ctx.events.on("session.deleted", () => seen.push("first"))
  const stopSecond = ctx.events.on("session.deleted", () => seen.push("second"))
  await send("session.deleted", { sessionId: "s1" })
  stopFirst()
  stopFirst()
  await send("session.deleted", { sessionId: "s2" })
  expect(seen).toEqual(["first", "second", "second"])
  expect(calls.map(({ method }) => method)).toEqual(["events.subscribe"])

  stopSecond()
  await send("session.deleted", { sessionId: "s3" })
  expect(seen).toHaveLength(3)
  expect(calls.at(-1)).toEqual({
    method: "events.unsubscribe",
    args: { name: "session.deleted", type: null, kind: null },
  })
})

test("a handler stopped by an earlier handler of the same event does not get that event", async () => {
  const { ctx, send } = eventContext()
  const seen: string[] = []
  ctx.events.on("session.deleted", () => stop())
  const stop = ctx.events.on("session.deleted", () => seen.push("stopped"))
  await send("session.deleted", { sessionId: "s1" })
  expect(seen).toEqual([])
})

test("a filtered and an unfiltered handler each get a matching transcript event once, and only the unfiltered one gets the others", async () => {
  const { ctx, send } = eventContext()
  const seen: string[] = []
  ctx.events.on("transcript.event", ({ event }) => seen.push(`all ${event.type}`))
  ctx.events.on("transcript.event", { type: "tool_call" }, ({ event }) =>
    seen.push(`filtered ${event.type}`),
  )
  await send("transcript.event", { session: {}, event: { type: "tool_call" } })
  await send("transcript.event", { session: {}, event: { type: "status" } })
  expect(seen).toEqual(["all tool_call", "filtered tool_call", "all status"])
})

test("handlers on two annotation kinds subscribe apart, and each gets the annotations of its own kind", async () => {
  const { ctx, calls, send } = eventContext()
  const seen: string[] = []
  ctx.events.on("annotation.changed", { kind: "pr" }, ({ annotation }) =>
    seen.push(annotation.data.url),
  )
  const stop = ctx.events.on("annotation.changed", { kind: "note" }, () => seen.push("note"))
  await send("annotation.changed", { annotation: { kind: "pr", data: { url: "u" } } })
  await send("annotation.changed", { annotation: { kind: "note", data: null } })
  expect(seen).toEqual(["u", "note"])
  stop()
  const name = "annotation.changed"
  expect(calls).toEqual([
    { method: "events.subscribe", args: { name, type: null, kind: "pr" } },
    { method: "events.subscribe", args: { name, type: null, kind: "note" } },
    { method: "events.unsubscribe", args: { name, type: null, kind: "note" } },
  ])
})

test("a handler stopped once the plugin is disposed leaves the subscription a reload made alone", () => {
  const { ctx, calls, dispose } = eventContext()
  const stop = ctx.events.on("session.created", () => {})
  dispose()
  stop()
  expect(calls.map(({ method }) => method)).toEqual(["events.subscribe"])
})
