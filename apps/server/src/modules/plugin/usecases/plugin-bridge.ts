import type { Annotation } from "@ivin/contracts/annotation"
import type { Harness } from "@ivin/contracts/harness"
import { callNotFound, type CallFailed, type PluginMethod } from "@ivin/contracts/plugin"
import type { Session } from "@ivin/contracts/session"
import type { MethodCaller, Tab } from "@ivin/plugin-api/server"
import {
  Context,
  Effect,
  Layer,
  PubSub,
  Queue,
  type Schema,
  type Scope,
  SubscriptionRef,
} from "effect"

export type PluginEvent =
  | { readonly kind: "transcript.event"; readonly session: Session; readonly event: unknown }
  | { readonly kind: "session.changed"; readonly session: Session; readonly previous: Session }
  | { readonly kind: "session.started"; readonly session: Session }
  | SessionLifeEvent
  | { readonly kind: "tab.opened" | "tab.closed"; readonly tab: Tab }
  | AnnotationEvent

// `projectPath` is the target's project; null when the target is no longer stored.
type AnnotationEvent =
  | {
      readonly kind: "annotation.changed"
      readonly annotation: Annotation
      readonly previous: Annotation | null
      readonly projectPath: string | null
    }
  | {
      readonly kind: "annotation.removed"
      readonly annotation: Annotation
      readonly projectPath: string | null
    }

export type SessionLifeEvent =
  | {
      readonly kind: "session.created" | "session.archived" | "session.restored"
      readonly session: Session
    }
  | { readonly kind: "session.deleted"; readonly sessionId: string; readonly projectPath: string }

export type WatchedKind = PluginEvent["kind"]

export interface SpawnOutcome {
  readonly env: Readonly<Record<string, string>>
  // One line per hook that threw or ran over the limit, naming its plugin.
  readonly warnings: ReadonlyArray<string>
}

export const NO_SPAWN_CHANGE: SpawnOutcome = { env: {}, warnings: [] }

export interface PluginBridgeService {
  // Builds the event only when a plugin watches its kind.
  readonly publish: (kind: WatchedKind, build: Effect.Effect<PluginEvent>) => Effect.Effect<void>
  // Also fires `session.started` when the session's `started` turns true.
  readonly publishChanged: (session: Session) => Effect.Effect<void>
  readonly publishLife: (event: SessionLifeEvent) => Effect.Effect<void>
  // The sessions as they are when the server starts, the `previous` of their first change.
  readonly remember: (sessions: ReadonlyArray<Session>) => void
  readonly events: Queue.Dequeue<PluginEvent>
  readonly watch: (kind: WatchedKind, watched: boolean) => void
  // Every event of `kinds` while the scope lasts, apart from the plugin host's queue.
  readonly listen: (
    kinds: ReadonlyArray<WatchedKind>,
  ) => Effect.Effect<PubSub.Subscription<PluginEvent>, never, Scope.Scope>
  readonly windowVisible: SubscriptionRef.SubscriptionRef<boolean>
  readonly beforeSpawn: (sessionId: string, harness: Harness) => Effect.Effect<SpawnOutcome>
  readonly callMethod: CallMethod
  // An agent tool only, with no time limit.
  readonly callTool: CallTool
  // Empty while the plugin host is down.
  readonly listMethods: Effect.Effect<ReadonlyArray<PluginMethod>>
  // Set by the run that owns the plugin host while it is up, null when it is down.
  readonly connect: (
    runner: {
      readonly beforeSpawn: (sessionId: string, harness: Harness) => Effect.Effect<SpawnOutcome>
      readonly callMethod: CallMethod
      readonly callTool: CallTool
      readonly listMethods: Effect.Effect<ReadonlyArray<PluginMethod>>
    } | null,
  ) => void
}

type CallMethod = (
  method: string,
  args: Schema.Json,
  caller: MethodCaller,
  // The protected methods a mini-app lists; a plugin's come from its own manifest.
  listed?: ReadonlyArray<string>,
) => Effect.Effect<Schema.Json, CallFailed>

type CallTool = (
  method: string,
  args: Schema.Json,
  sessionId: string,
) => Effect.Effect<Schema.Json, CallFailed>

export class PluginBridge extends Context.Service<PluginBridge, PluginBridgeService>()(
  "ivin/server/PluginBridge",
) {}

const EVENT_BUFFER = 1024

export const layerPluginBridge = Layer.effect(PluginBridge)(
  Effect.gen(function* () {
    const events = yield* Queue.sliding<PluginEvent>(EVENT_BUFFER)
    const windowVisible = yield* SubscriptionRef.make(true)
    const watched = new Set<WatchedKind>()
    const broadcast = yield* PubSub.sliding<PluginEvent>(EVENT_BUFFER)
    const listeners = new Map<WatchedKind, number>()
    const listened = (kind: WatchedKind) => (listeners.get(kind) ?? 0) > 0
    // Kept whether or not a plugin watches, so a plugin that subscribes later gets a true `previous`.
    const lastGiven = new Map<string, Session>()
    let runner: Parameters<PluginBridgeService["connect"]>[0] = null
    const wanted = (kind: WatchedKind) => watched.has(kind) || listened(kind)
    const publish: PluginBridgeService["publish"] = (kind, build) =>
      Effect.suspend(() => {
        const toHost = watched.has(kind)
        const toListeners = listened(kind)
        if (!toHost && !toListeners) return Effect.void
        return build.pipe(
          Effect.tap((event) => (toHost ? Queue.offer(events, event) : Effect.void)),
          Effect.tap((event) => (toListeners ? PubSub.publish(broadcast, event) : Effect.void)),
          Effect.asVoid,
        )
      })
    return {
      publish,
      publishChanged: (session) =>
        Effect.suspend(() => {
          if (!wanted("session.changed") && !wanted("session.started")) {
            lastGiven.set(session.id, session)
            return Effect.void
          }
          const previous = lastGiven.get(session.id) ?? session
          // A publish may carry the state unchanged, which is no change to report.
          if (previous !== session && JSON.stringify(previous) === JSON.stringify(session))
            return Effect.void
          lastGiven.set(session.id, session)
          const changed = publish(
            "session.changed",
            Effect.succeed({ kind: "session.changed", session, previous }),
          )
          if (previous.started || !session.started) return changed
          return publish(
            "session.started",
            Effect.succeed({ kind: "session.started", session }),
          ).pipe(Effect.andThen(changed))
        }),
      publishLife: (event) =>
        Effect.suspend(() => {
          if (event.kind === "session.deleted") lastGiven.delete(event.sessionId)
          else if (event.kind === "session.archived") lastGiven.delete(event.session.id)
          else lastGiven.set(event.session.id, event.session)
          return publish(event.kind, Effect.succeed(event))
        }),
      remember: (sessions) => {
        for (const session of sessions) lastGiven.set(session.id, session)
      },
      events,
      watch: (kind, isWatched) => void (isWatched ? watched.add(kind) : watched.delete(kind)),
      listen: (kinds) =>
        Effect.gen(function* () {
          const subscription = yield* PubSub.subscribe(broadcast)
          yield* Effect.acquireRelease(
            Effect.sync(() => {
              for (const kind of kinds) listeners.set(kind, (listeners.get(kind) ?? 0) + 1)
            }),
            () =>
              Effect.sync(() => {
                for (const kind of kinds) listeners.set(kind, (listeners.get(kind) ?? 1) - 1)
              }),
          )
          return subscription
        }),
      windowVisible,
      beforeSpawn: (sessionId, harness) =>
        Effect.suspend(() =>
          runner === null
            ? Effect.succeed(NO_SPAWN_CHANGE)
            : runner.beforeSpawn(sessionId, harness),
        ),
      callMethod: (method, args, caller, listed) =>
        Effect.suspend(() =>
          runner === null
            ? Effect.fail(callNotFound(method))
            : runner.callMethod(method, args, caller, listed),
        ),
      callTool: (method, args, sessionId) =>
        Effect.suspend(() =>
          runner === null
            ? Effect.fail(callNotFound(method))
            : runner.callTool(method, args, sessionId),
        ),
      listMethods: Effect.suspend(() =>
        runner === null ? Effect.succeed([]) : runner.listMethods,
      ),
      connect: (next) => void (runner = next),
    }
  }),
)
