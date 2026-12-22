import { MethodError, type Json } from "@ivin/plugin-api/server"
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

const methodContext = () => {
  const calls: Array<{ method: string; args: unknown }> = []
  const context = makePluginContext((method, args) => {
    calls.push({ method, args })
    return Promise.resolve(null)
  })
  const run = (name: string, args: Json) =>
    context.dispatch("method", { name, args, caller: { kind: "window" }, call: null })
  return { ...context, calls, run }
}

const numberArgs = {
  type: "object",
  properties: { issue: { type: "object", properties: { number: { type: "integer" } } } },
  required: ["issue"],
}

test("a method is registered by its short name and called by its full id", async () => {
  const { ctx, calls, run } = methodContext()
  ctx.methods.register("status", {}, (_args, { caller }) => caller.kind)
  await ctx.methods.call("copilot.status")

  expect(calls).toEqual([
    { method: "methods.register", args: { name: "status", description: null, agentTool: false } },
    { method: "methods.call", args: { method: "copilot.status", args: null } },
  ])
  expect(await run("status", null)).toBe("window")
})

test("a name with a dot, an agent tool with no schema and a schema that is not one are refused", () => {
  const { ctx, calls } = methodContext()
  expect(() => ctx.methods.register("github.refresh", {}, () => null)).toThrow("github.refresh")
  expect(() => ctx.methods.register("tool", { agentTool: true } as never, () => null)).toThrow(
    "needs args",
  )
  expect(() => ctx.methods.register("bad", { args: { type: "nope" } }, () => null)).toThrow(
    "the method bad",
  )
  expect(calls).toEqual([])
})

test("wrong arguments fail with invalid_args naming the field, and the handler does not run", async () => {
  const { ctx, run } = methodContext()
  let runs = 0
  ctx.methods.register("read", { args: numberArgs }, () => void (runs += 1))
  await expect(run("read", { issue: { number: "4" } })).rejects.toMatchObject({
    code: "invalid_args",
    details: { fields: [{ field: "issue.number", message: "must be integer" }] },
  })
  expect(runs).toBe(0)
  await run("read", { issue: { number: 4 } })
  expect(runs).toBe(1)
})

test("a call with no arguments gives an object to a method whose schema takes one", async () => {
  const { ctx, run } = methodContext()
  ctx.methods.register("list", { args: { type: "object" } }, (args) => args)
  ctx.methods.register("any", {}, (args) => args)
  expect(await run("list", null)).toEqual({})
  expect(await run("any", null)).toBeNull()
})

test("a handler fails with its own code and details, and with failed when it throws ivin's code or a plain error", async () => {
  const { ctx, run } = methodContext()
  const throwing = (name: string, error: Error) =>
    ctx.methods.register(name, {}, () => Promise.reject(error))
  throwing("own", new MethodError("rate_limited", "Wait.", { seconds: 30 }))
  throwing("ivins", new MethodError("not_found", "No such pod."))
  throwing("number", new MethodError(42 as never, "exit 42"))
  throwing("plain", new Error("boom"))
  await expect(run("own", null)).rejects.toMatchObject({
    code: "rate_limited",
    message: "Wait.",
    details: { seconds: 30 },
  })
  await expect(run("ivins", null)).rejects.toMatchObject({
    code: "failed",
    message: "No such pod.",
  })
  await expect(run("number", null)).rejects.toMatchObject({ code: "failed", message: "exit 42" })
  await expect(run("plain", null)).rejects.toMatchObject({ code: "failed", message: "boom" })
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

test("exec writes its input to the program, and one that never reads it still gives its exit code", async () => {
  const { ctx } = makePluginContext()
  expect(await ctx.exec("cat", [], { input: '{"a":1}' })).toMatchObject({
    stdout: '{"a":1}',
    exitCode: 0,
  })
  const ignored = await ctx.exec("false", [], { input: "x".repeat(1_000_000) })
  expect(ignored.exitCode).toBe(1)
})
