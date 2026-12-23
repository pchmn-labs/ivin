import { useAtomSet, useAtomValue } from "@effect/atom-react"
import {
  SessionMark,
  statusLabel,
  useOpenTab,
  useSessions,
  type Session,
} from "@ivin/plugin-api/ui"
import { AsyncResult } from "effect/reactivity"
import { archivedSessionsOf } from "../src/modules/session/atoms/list-archived-sessions.ts"
import { restoreSessionAtom } from "../src/modules/session/atoms/restore-session.ts"

export interface Relative {
  readonly session: Session
  readonly role: "parent" | "child"
}

const NONE: ReadonlyArray<Session> = []

// The parent first, then the children, oldest first. An archived parent stays; an archived child leaves.
export const useFamily = (sessionId: string): ReadonlyArray<Relative> => {
  const sessions = useSessions()
  const me = sessions.find(({ id }) => id === sessionId)
  const archived = AsyncResult.getOrElse(
    useAtomValue(archivedSessionsOf(me?.projectPath ?? "")),
    () => NONE,
  )
  const parent = [...sessions, ...archived].find(({ id }) => id === me?.parentSessionId)
  const children = sessions
    .filter((session) => session.parentSessionId === sessionId)
    .toSorted((a, b) => a.createdAt.epochMilliseconds - b.createdAt.epochMilliseconds)
  return [
    ...(parent === undefined ? [] : [{ session: parent, role: "parent" } as const]),
    ...children.map((session) => ({ session, role: "child" }) as const),
  ]
}

// An archived parent is restored first, as a click in the archived sessions does.
export const useOpenRelative = () => {
  const openTab = useOpenTab()
  const restore = useAtomSet(restoreSessionAtom, { mode: "promise" })
  return ({ session }: Relative) => {
    if (session.archivedAt === null) openTab(session.id)
    else
      void restore({ projectPath: session.projectPath, sessionId: session.id }).then(() =>
        openTab(session.id),
      )
  }
}

export const statusText = ({ archivedAt, status, waitingFor, unseen }: Session) => {
  if (archivedAt !== null) return "Archived"
  if (status === "waiting") return waitingFor === "question" ? "Asks a question" : "Needs approval"
  if (status === "idle" && unseen) return "Finished"
  return statusLabel(status)
}

export const waitingCount = (family: ReadonlyArray<Relative>) =>
  family.filter(({ session }) => session.status === "waiting").length

export const countText = (family: ReadonlyArray<Relative>) => {
  const children = family.filter(({ role }) => role === "child").length
  const counted = `${children} child ${children === 1 ? "session" : "sessions"}`
  return children === family.length ? counted : `Parent and ${counted}`
}

export function Mark({ session }: { session: Session }) {
  return (
    <span className="family-mark" data-archived={session.archivedAt !== null || undefined}>
      <SessionMark
        status={session.status}
        waitingFor={session.waitingFor}
        harness={session.harness}
        sessionId={session.id}
        unseen={session.unseen}
        tasks={session.backgroundTasks}
      />
    </span>
  )
}

export function NeedsYou({ count }: { count: number }) {
  if (count === 0) return null
  return (
    <span className="family-needs">
      {count} {count === 1 ? "needs" : "need"} you
    </span>
  )
}

// `named`: says "Parent" or "Child" before the status, where nothing around the row does.
export function FamilyRow({ relative, named }: { relative: Relative; named: boolean }) {
  const open = useOpenRelative()
  const { session, role } = relative
  return (
    <button type="button" className="family-row" onClick={() => open(relative)}>
      <Mark session={session} />
      <span className="family-title" title={session.title}>
        {session.title}
      </span>
      <span className="family-meta">
        {named && <>{role === "parent" ? "Parent" : "Child"} · </>}
        <span data-status={session.archivedAt === null ? session.status : undefined}>
          {statusText(session)}
        </span>
      </span>
    </button>
  )
}
