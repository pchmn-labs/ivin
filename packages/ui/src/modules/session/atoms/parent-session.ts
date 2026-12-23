import type { Session } from "@ivin/contracts/session"
import { Option } from "effect"
import { Atom, AsyncResult } from "effect/reactivity"
import { archivedSessionsOf } from "./list-archived-sessions.ts"
import { sessionsOf } from "./list-sessions.ts"
import { openSessionOf } from "./open-sessions.ts"

export const parentSessionOf = Atom.family((sessionId: string) =>
  Atom.readable((get): Session | undefined => {
    const session = get(openSessionOf(sessionId))
    const parentId = session?.parentSessionId
    if (session === undefined || parentId === undefined || parentId === null) return undefined
    const open = get(openSessionOf(parentId))
    if (open !== undefined) return open
    const listed = get(archivedSessionsOf(session.projectPath))
    const archived = AsyncResult.getOrElse(listed, (): ReadonlyArray<Session> => [])
    const parent = archived.find(({ id }) => id === parentId)
    if (parent !== undefined) return parent
    // Being archived, it leaves the open list before the archived one holds it.
    const moving =
      listed.waiting ||
      AsyncResult.isInitial(listed) ||
      get(sessionsOf(session.projectPath).archiving).includes(parentId)
    return moving ? Option.getOrUndefined(get.self<Session | undefined>()) : undefined
  }),
)
