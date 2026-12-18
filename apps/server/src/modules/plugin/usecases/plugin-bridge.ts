import type { Harness } from "@ivin/contracts/harness"
import { CommandNotFound, type CommandFailed, type PluginCommand } from "@ivin/contracts/plugin"
import type { Session } from "@ivin/contracts/session"
import type { Tab } from "@ivin/plugin-api/server"
import { Context, Effect, Layer, Queue, type Schema, SubscriptionRef } from "effect"

export type PluginEvent =
  | { readonly kind: "transcript"; readonly session: Session; readonly event: unknown }
  | { readonly kind: "sessionChanged"; readonly session: Session; readonly previous: Session }
  | { readonly kind: "sessionStarted"; readonly session: Session }
  | SessionLifeEvent
  | { readonly kind: "tabOpened" | "tabClosed"; readonly tab: Tab }

export type SessionLifeEvent =
  | {
      readonly kind: "sessionCreated" | "sessionArchived" | "sessionRestored"
      readonly session: Session
    }
  | { readonly kind: "sessionDeleted"; readonly sessionId: string }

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
  // Also fires `sessionStarted` when the session's `started` turns true.
  readonly publishChanged: (session: Session) => Effect.Effect<void>
  readonly publishLife: (event: SessionLifeEvent) => Effect.Effect<void>
  // The sessions as they are when the server starts, the `previous` of their first change.
  readonly remember: (sessions: ReadonlyArray<Session>) => void
  readonly events: Queue.Dequeue<PluginEvent>
  readonly watch: (kind: WatchedKind, watched: boolean) => void
  readonly windowVisible: SubscriptionRef.SubscriptionRef<boolean>
  readonly beforeSpawn: (sessionId: string, harness: Harness) => Effect.Effect<SpawnOutcome>
  readonly runCommand: RunCommand
  // An agent tool only, with no time limit.
  readonly callTool: RunCommand
  // Empty while the plugin host is down.
  readonly listCommands: Effect.Effect<ReadonlyArray<PluginCommand>>
  // Set by the run that owns the plugin host while it is up, null when it is down.
  readonly connect: (
    runner: {
      readonly beforeSpawn: (sessionId: string, harness: Harness) => Effect.Effect<SpawnOutcome>
      readonly runCommand: RunCommand
      readonly callTool: RunCommand
      readonly listCommands: Effect.Effect<ReadonlyArray<PluginCommand>>
    } | null,
  ) => void
}

type RunCommand = (
  command: string,
  args: Schema.Json,
  sessionId: string | null,
) => Effect.Effect<Schema.Json, CommandNotFound | CommandFailed>

export class PluginBridge extends Context.Service<PluginBridge, PluginBridgeService>()(
  "ivin/server/PluginBridge",
) {}

const EVENT_BUFFER = 1024

export const layerPluginBridge = Layer.effect(PluginBridge)(
  Effect.gen(function* () {
    const events = yield* Queue.sliding<PluginEvent>(EVENT_BUFFER)
    const windowVisible = yield* SubscriptionRef.make(true)
    const watched = new Set<WatchedKind>()
    // Kept whether or not a plugin watches, so a plugin that subscribes later gets a true `previous`.
    const lastGiven = new Map<string, Session>()
    let runner: Parameters<PluginBridgeService["connect"]>[0] = null
    const publish: PluginBridgeService["publish"] = (kind, build) =>
      Effect.suspend(() =>
        watched.has(kind)
          ? build.pipe(Effect.flatMap((event) => Queue.offer(events, event)))
          : Effect.void,
      )
    return {
      publish,
      publishChanged: (session) =>
        Effect.suspend(() => {
          const previous = lastGiven.get(session.id) ?? session
          // A publish may carry the state unchanged, which is no change to report.
          if (previous !== session && JSON.stringify(previous) === JSON.stringify(session))
            return Effect.void
          lastGiven.set(session.id, session)
          const changed = publish(
            "sessionChanged",
            Effect.succeed({ kind: "sessionChanged", session, previous }),
          )
          if (previous.started || !session.started) return changed
          return publish(
            "sessionStarted",
            Effect.succeed({ kind: "sessionStarted", session }),
          ).pipe(Effect.andThen(changed))
        }),
      publishLife: (event) =>
        Effect.suspend(() => {
          if (event.kind === "sessionDeleted") lastGiven.delete(event.sessionId)
          else if (event.kind === "sessionArchived") lastGiven.delete(event.session.id)
          else lastGiven.set(event.session.id, event.session)
          return publish(event.kind, Effect.succeed(event))
        }),
      remember: (sessions) => {
        for (const session of sessions) lastGiven.set(session.id, session)
      },
      events,
      watch: (kind, isWatched) => void (isWatched ? watched.add(kind) : watched.delete(kind)),
      windowVisible,
      beforeSpawn: (sessionId, harness) =>
        Effect.suspend(() =>
          runner === null
            ? Effect.succeed(NO_SPAWN_CHANGE)
            : runner.beforeSpawn(sessionId, harness),
        ),
      runCommand: (command, args, sessionId) =>
        Effect.suspend(() =>
          runner === null
            ? Effect.fail(new CommandNotFound({ command }))
            : runner.runCommand(command, args, sessionId),
        ),
      callTool: (command, args, sessionId) =>
        Effect.suspend(() =>
          runner === null
            ? Effect.fail(new CommandNotFound({ command }))
            : runner.callTool(command, args, sessionId),
        ),
      listCommands: Effect.suspend(() =>
        runner === null ? Effect.succeed([]) : runner.listCommands,
      ),
      connect: (next) => void (runner = next),
    }
  }),
)
