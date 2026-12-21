import {
  PluginHandlerFailed,
  type HostCall,
  type HostGroupStopped,
  type HostLog,
  type PluginGroup,
} from "@ivin/contracts/plugin"
import { Effect, Exit, Queue, Scope, Stream } from "effect"
import type { PluginHostLauncher, RunningPluginHost } from "./plugin-host.ts"

export interface RoutedPluginHost extends RunningPluginHost {
  // Starts the host process the group runs in, when it needs one; false when it did not start, and the group is reported stopped.
  readonly prepare: (group: PluginGroup) => Effect.Effect<boolean>
  // Closes the host process, when one runs; the next activation outside the server starts another.
  readonly stopProcess: Effect.Effect<void>
  // Kills the host process; each of its other groups is reported stopped.
  readonly kill: (group: PluginGroup, reason: string) => Effect.Effect<void>
}

interface Child {
  readonly host: RunningPluginHost
  readonly scope: Scope.Closeable
}

const runsInServer = (group: PluginGroup) => group === "builtin"

// The built-in plugins run in workers of the server; the others in the host process, started on their first activation.
export const routePluginHost = (launcher: PluginHostLauncher) =>
  Effect.gen(function* () {
    const outer = yield* Effect.scope
    const own = yield* launcher.launchInServer
    const logs = yield* Queue.unbounded<HostLog>()
    const calls = yield* Queue.unbounded<HostCall>()
    const stops = yield* Queue.unbounded<HostGroupStopped>()
    // Each side numbers its calls from 1: the server sees these numbers instead.
    const callers = new Map<number, { readonly side: RunningPluginHost; readonly callId: number }>()
    let lastCallId = 0
    const groupOf = new Map<string, PluginGroup>()
    let child: Child | null = null

    const forward = (side: RunningPluginHost) =>
      Effect.all(
        [
          side.logs.pipe(Stream.runForEach((log) => Queue.offer(logs, log))),
          side.stopped.pipe(Stream.runForEach((stop) => Queue.offer(stops, stop))),
          side.calls.pipe(
            Stream.runForEach((call) =>
              Effect.suspend(() => {
                lastCallId += 1
                callers.set(lastCallId, { side, callId: call.callId })
                return Queue.offer(calls, { ...call, callId: lastCallId })
              }),
            ),
          ),
        ],
        { concurrency: "unbounded", discard: true },
      )
    yield* Effect.forkScoped(forward(own))

    const childGroups = () => new Set([...groupOf.values()].filter((group) => !runsInServer(group)))

    // Reports each group that ran in it stopped, except `spared`; null reports none.
    const closeChild = (current: Child, reason: string | null, spared?: PluginGroup) =>
      Effect.gen(function* () {
        if (child !== current) return
        child = null
        const groups = childGroups()
        for (const [id, group] of groupOf) if (!runsInServer(group)) groupOf.delete(id)
        for (const [callId, { side }] of callers) if (side === current.host) callers.delete(callId)
        yield* Scope.close(current.scope, Exit.void)
        if (reason === null) return
        for (const group of groups) {
          if (group !== spared) yield* Queue.offer(stops, { group, culprit: null, reason })
        }
      })

    const startChild = Effect.gen(function* () {
      const scope = yield* Scope.fork(outer)
      const launched = yield* launcher.launch.pipe(
        Scope.provide(scope),
        Effect.onInterrupt(() => Scope.close(scope, Exit.void)),
        Effect.result,
      )
      if (launched._tag === "Failure") {
        yield* Scope.close(scope, Exit.void)
        yield* Effect.logError(`the plugin host did not start: ${launched.failure.reason}`)
        return launched.failure.reason
      }
      const current: Child = { host: launched.success, scope }
      child = current
      yield* Effect.forkIn(forward(current.host), scope)
      // Forked outside the child's scope, which it closes.
      yield* Effect.forkIn(
        current.host.exited.pipe(
          Effect.flatMap(({ reason }) =>
            closeChild(current, `the plugin host process stopped (${reason})`),
          ),
        ),
        outer,
      )
      return current
    })

    const sideOf = (group: PluginGroup | undefined) =>
      group === undefined ? null : runsInServer(group) ? own : (child?.host ?? null)

    const prepare = (group: PluginGroup) =>
      Effect.gen(function* () {
        if (runsInServer(group)) return own
        const current = child ?? (yield* startChild)
        if (typeof current !== "string") return current.host
        // The supervisor retries once the group has rested.
        yield* Queue.offer(stops, { group, culprit: null, reason: current })
        return null
      })

    const host: RoutedPluginHost = {
      prepare: (group) => Effect.map(prepare(group), (side) => side !== null),
      activate: (plugin) =>
        Effect.gen(function* () {
          groupOf.set(plugin.id, plugin.group)
          const side = yield* prepare(plugin.group)
          return yield* side === null ? Effect.never : side.activate(plugin)
        }),
      deactivate: (id) =>
        Effect.suspend(() => {
          const side = sideOf(groupOf.get(id))
          groupOf.delete(id)
          return side === null ? Effect.void : side.deactivate(id)
        }),
      ping: (group) => sideOf(group)?.ping(group) ?? Effect.void,
      culprit: (group) => sideOf(group)?.culprit(group) ?? Effect.succeed(null),
      restartGroup: (group) =>
        Effect.suspend(() => {
          const side = sideOf(group)
          for (const [id, held] of groupOf) if (held === group) groupOf.delete(id)
          return side === null ? Effect.void : side.restartGroup(group)
        }),
      logs: Stream.fromQueue(logs),
      calls: Stream.fromQueue(calls),
      stopped: Stream.fromQueue(stops),
      reply: (reply) =>
        Effect.suspend(() => {
          const caller = callers.get(reply.callId)
          callers.delete(reply.callId)
          return caller === undefined
            ? Effect.void
            : caller.side.reply({ ...reply, callId: caller.callId })
        }),
      dispatch: (dispatch) =>
        Effect.suspend(() => {
          const group = groupOf.get(dispatch.id)
          if (group !== undefined && runsInServer(group)) return own.dispatch(dispatch)
          const current = child
          if (group === undefined || current === null) {
            return Effect.fail(new PluginHandlerFailed({ reason: "The plugin is not active." }))
          }
          return current.host
            .dispatch(dispatch)
            .pipe(
              Effect.raceFirst(
                Effect.andThen(
                  current.host.exited,
                  Effect.fail(new PluginHandlerFailed({ reason: "Its plugin worker stopped." })),
                ),
              ),
            )
        }),
      exited: Effect.never,
      stopProcess: Effect.suspend(() => (child === null ? Effect.void : closeChild(child, null))),
      kill: (group, reason) =>
        Effect.suspend(() => (child === null ? Effect.void : closeChild(child, reason, group))),
    }
    return host
  })
