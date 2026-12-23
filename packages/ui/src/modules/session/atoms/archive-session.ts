import { SessionRpcs } from "@ivin/contracts/session"
import { TabRpcs } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { closingTab } from "../../tab/atoms/close-tab.ts"
import { archivedSessionsOf } from "./list-archived-sessions.ts"
import { forgetSessionAtom } from "./forget-session.ts"
import { sessionsOf } from "./list-sessions.ts"
import { recordingFailure } from "./session-action-failure.ts"

export const archiveSessionAtom = serverRuntime.fn<{
  readonly projectPath: string
  readonly sessionId: string
}>()(
  ({ projectPath, sessionId }) =>
    Effect.gen(function* () {
      const sessionClient = yield* rpcClient(SessionRpcs)
      const tabClient = yield* rpcClient(TabRpcs)
      const sessions = sessionsOf(projectPath)
      const before = yield* sessions.get(sessionId)
      // The server may have archived the session before it failed.
      const putBack = sessionClient["session.list"]({ projectPath }).pipe(
        Effect.map((listed) => listed.filter((session) => session.id === sessionId)),
        Effect.orElseSucceed(() => (before ? [before] : [])),
        Effect.flatMap((kept) => sessions.upsert(kept)),
      )
      const archive = sessionClient["session.archive"]({ sessionId }).pipe(
        Effect.andThen(tabClient["tab.list"]({ projectPath })),
      )
      yield* Atom.update(sessions.archiving, (ids) => [...ids, sessionId])
      yield* sessions.remove(sessionId)
      yield* closingTab(
        projectPath,
        sessionId,
      )(archive).pipe(
        // Before `archiving` drops it, so its child never sees it in neither list.
        Effect.tap(() => Atom.refresh(archivedSessionsOf(projectPath))),
        Effect.onError(() => putBack),
        Effect.ensuring(
          Atom.update(sessions.archiving, (ids) => ids.filter((id) => id !== sessionId)),
        ),
      )
      yield* Atom.set(forgetSessionAtom, { sessionId, keepDraft: false, keepUnsaved: false })
    }).pipe(recordingFailure("archive", sessionId)),
  { concurrent: true },
)
