import type { HostCall, HostDispatch, HostReply } from "@ivin/contracts/plugin"
import type { Session } from "@ivin/contracts/session"
import { Effect, Queue, Stream } from "effect"
import { expect, test } from "vitest"
import { NO_PERMISSIONS } from "../rules/permissions.ts"
import { PluginBridge, type PluginEvent } from "./plugin-bridge.ts"
import type { RunningPluginHost } from "./plugin-host.ts"
import { layerPluginStubs } from "./plugin-stubs.ts"
import { serveHost } from "./serve-host.ts"

const session = { id: "s1" } as Session

// Plugins `a` and `b` on a host that answers every dispatch and keeps what it was sent.
type Call = (id: string, method: string, args: HostCall["args"]) => Effect.Effect<HostReply>

const withHost = <A>(
  use: (host: {
    readonly call: Call
    readonly publish: (event: PluginEvent) => Effect.Effect<void>
    // The transcript event types or event names sent, by plugin, once the queue is empty.
    readonly sent: Effect.Effect<ReadonlyArray<string>>
  }) => Effect.Effect<A, never, PluginBridge>,
  // What happens while a plugin handles an event.
  whileHandling: (id: string, call: Call) => Effect.Effect<unknown> = () => Effect.void,
  protection: () => string | null = () => null,
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const calls = yield* Queue.unbounded<HostCall>()
      const replies = yield* Queue.unbounded<HostReply>()
      const dispatched = yield* Queue.unbounded<HostDispatch>()
      const host = {
        calls: Stream.fromQueue(calls),
        reply: (reply: HostReply) => Queue.offer(replies, reply).pipe(Effect.asVoid),
        dispatch: (dispatch: HostDispatch) =>
          Queue.offer(dispatched, dispatch).pipe(
            Effect.andThen(Effect.suspend(() => whileHandling(dispatch.id, call))),
            Effect.as(null),
          ),
      } as unknown as RunningPluginHost
      yield* serveHost(host, {
        order: () => ["a", "b"],
        permissions: () => NO_PERMISSIONS,
        protection,
        callLimit: "1 second",
      })
      const bridge = yield* PluginBridge
      let callId = 0
      const call: Call = (id, method, args) =>
        Queue.offer(calls, { callId: ++callId, id, method, args }).pipe(
          Effect.andThen(Queue.take(replies)),
        )
      const publish = (event: PluginEvent) => bridge.publish(event.kind, Effect.succeed(event))
      const sent = Effect.gen(function* () {
        yield* call("a", "events.subscribe", { name: "tab.closed" })
        yield* publish({ kind: "tab.closed", tab: { projectPath: "/p", sessionId: "last" } })
        const seen: string[] = []
        for (;;) {
          const { id, payload } = yield* Queue.take(dispatched)
          const { name, event } = payload as {
            name: string
            event: { event?: { type: string } }
          }
          if (name === "tab.closed") return seen
          seen.push(`${id} ${event.event?.type ?? name}`)
        }
      })
      return yield* use({ call, publish, sent })
    }).pipe(Effect.provide(layerPluginStubs), Effect.scoped),
  )

const transcript = (type: string): PluginEvent => ({
  kind: "transcript.event",
  session,
  event: { type },
})

test("a plugin with a type filter is sent no transcript event of another type, and one that also asks for all gets each once", async () => {
  const sent = await withHost(({ call, publish, sent }) =>
    Effect.gen(function* () {
      yield* call("a", "events.subscribe", { name: "transcript.event", type: "tool_call" })
      yield* call("b", "events.subscribe", { name: "transcript.event", type: "tool_call" })
      yield* call("b", "events.subscribe", { name: "transcript.event" })
      yield* publish(transcript("tool_call"))
      yield* publish(transcript("status"))
      return yield* sent
    }),
  )
  expect(sent).toEqual(["a tool_call", "b tool_call", "b status"])
})

test("a plugin that unsubscribed is sent nothing more, and another plugin still is", async () => {
  const sent = await withHost(({ call, publish, sent }) =>
    Effect.gen(function* () {
      yield* call("a", "events.subscribe", { name: "session.created" })
      yield* call("b", "events.subscribe", { name: "session.created" })
      yield* call("a", "events.unsubscribe", { name: "session.created" })
      yield* publish({ kind: "session.created", session })
      return yield* sent
    }),
  )
  expect(sent).toEqual(["b session.created"])
})

test("a plugin that keeps only a type filter while an earlier plugin handles an event is not sent that event of another type", async () => {
  const sent = await withHost(
    ({ call, publish, sent }) =>
      Effect.gen(function* () {
        yield* call("a", "events.subscribe", { name: "transcript.event" })
        yield* call("b", "events.subscribe", { name: "transcript.event" })
        yield* call("b", "events.subscribe", { name: "transcript.event", type: "tool_call" })
        yield* publish(transcript("status"))
        return yield* sent
      }),
    (id, call) =>
      id === "a" ? call("b", "events.unsubscribe", { name: "transcript.event" }) : Effect.void,
  )
  expect(sent).toEqual(["a status"])
})

test("a plugin's method gets the plugin's own id, and a name that holds another plugin's is refused", async () => {
  const { named, registered } = await withHost(({ call }) =>
    Effect.gen(function* () {
      const bridge = yield* PluginBridge
      const method = { description: null, agentTool: false }
      yield* call("a", "methods.register", { ...method, name: "hi" })
      const named = yield* call("a", "methods.register", { ...method, name: "b.hi" })
      // Unregistering reaches the plugin's own methods only.
      yield* call("b", "methods.register", { ...method, name: "stays" })
      yield* call("a", "methods.unregister", { name: "stays" })
      return { named, registered: yield* bridge.listMethods }
    }),
  )
  expect(named.failure?.message).toContain('"b.hi" is not a method\'s name')
  expect(registered.map(({ method, plugin }) => ({ method, plugin }))).toEqual([
    { method: "a.hi", plugin: "a" },
    { method: "b.stays", plugin: "b" },
  ])
})

test("a protected method stays so while the version that protects it runs, though the next one's manifest does not", async () => {
  let manifest: string | null = "Open the vault"
  const refused = await withHost(
    ({ call }) =>
      Effect.gen(function* () {
        const bridge = yield* PluginBridge
        yield* call("a", "methods.register", { name: "open", description: null, agentTool: false })
        manifest = null
        return yield* bridge
          .callMethod("a.open", null, { kind: "window" })
          .pipe(Effect.flip, Effect.orDie)
      }),
    undefined,
    () => manifest,
  )
  expect(refused).toMatchObject({ code: "not_permitted" })
})
