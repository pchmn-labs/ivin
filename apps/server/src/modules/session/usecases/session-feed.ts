import type { Session, SessionChange } from "@ivin/contracts/session"
import { Context, Effect, Layer, type Scope, type Stream } from "effect"
import { makeWatcherFeed } from "../../../shared/usecases/watcher-feed.ts"
import { PluginBridge } from "../../plugin/usecases/plugin-bridge.ts"
import { SessionStore } from "./session-store.ts"

const WATCHER_BUFFER = 256

const projectOf = (change: SessionChange) =>
  change._tag === "changed" ? change.session.projectPath : change.projectPath

export class SessionFeed extends Context.Service<
  SessionFeed,
  {
    // Publishes the stored state of the session, an archived session as removed, and returns it.
    readonly publish: (sessionId: string) => Effect.Effect<Session | null>
    readonly publishRestored: (sessionId: string) => Effect.Effect<void>
    readonly publishRemoved: (projectPath: string, sessionId: string) => Effect.Effect<void>
    readonly watch: (
      projectPath: string,
      current: Effect.Effect<readonly SessionChange[]>,
    ) => Effect.Effect<Stream.Stream<SessionChange>, never, Scope.Scope>
  }
>()("ivin/server/SessionFeed") {}

export const layerSessionFeed = Layer.effect(SessionFeed)(
  Effect.gen(function* () {
    const store = yield* SessionStore
    const bridge = yield* PluginBridge
    const feed = makeWatcherFeed<string, SessionChange>({
      capacity: WATCHER_BUFFER,
      matches: (projectPath, change) => projectOf(change) === projectPath,
      isRemoval: (change) => change._tag === "removed",
    })
    bridge.remember((yield* store.listAll).filter((session) => session.archivedAt === null))
    const publishRemoved = (projectPath: string, sessionId: string) =>
      feed.publish({ _tag: "removed", projectPath, sessionId })
    const publishWith = (
      sessionId: string,
      tellPlugins: (session: Session) => Effect.Effect<void>,
    ) =>
      store.findById(sessionId).pipe(
        Effect.tap((session) => {
          if (!session) return Effect.void
          if (session.archivedAt !== null) return publishRemoved(session.projectPath, session.id)
          return feed
            .publish({ _tag: "changed", session })
            .pipe(Effect.andThen(tellPlugins(session)))
        }),
      )
    return {
      publish: (sessionId) => publishWith(sessionId, bridge.publishChanged),
      publishRestored: (sessionId) =>
        publishWith(sessionId, (session) =>
          bridge.publishLife({ kind: "session.restored", session }),
        ),
      publishRemoved,
      watch: feed.watch,
    }
  }),
)
