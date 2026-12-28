import { statusLabel, type Session } from "@ivin/plugin-api/ui"

export interface Relative {
  readonly session: Session
  readonly role: "parent" | "child"
}

export const familyOf = (
  sessionId: string,
  parent: Session | undefined,
  sessions: ReadonlyArray<Session>,
): ReadonlyArray<Relative> => [
  ...(parent === undefined ? [] : [{ session: parent, role: "parent" } as const]),
  ...sessions
    .filter((session) => session.parentSessionId === sessionId)
    .toSorted((a, b) => a.createdAt.epochMilliseconds - b.createdAt.epochMilliseconds)
    .map((session) => ({ session, role: "child" }) as const),
]

const isWaiting = ({ session }: Relative) => session.status === "waiting"

const urgency = (relative: Relative) =>
  relative.role === "parent" ? 0 : isWaiting(relative) ? 1 : 2

export const waitingFirst = (family: ReadonlyArray<Relative>) =>
  family.toSorted((a, b) => urgency(a) - urgency(b))

export const countText = (family: ReadonlyArray<Relative>) => {
  const only = family.length === 1 ? family[0] : undefined
  if (only !== undefined) return only.role === "parent" ? "Parent session" : "Child session"
  const children = family.filter(({ role }) => role === "child").length
  const counted = `${children} child ${children === 1 ? "session" : "sessions"}`
  return children === family.length ? counted : `Parent and ${counted}`
}

export const needsYouText = (family: ReadonlyArray<Relative>) => {
  const waiting = family.filter(isWaiting).length
  if (waiting === 0) return undefined
  return `${waiting} ${waiting === 1 ? "needs" : "need"} you`
}

export const statusText = ({
  archivedAt,
  status,
  waitingFor,
  unseen,
}: Pick<Session, "archivedAt" | "status" | "waitingFor" | "unseen">) => {
  if (archivedAt !== null) return "Archived"
  if (status === "waiting") return waitingFor === "question" ? "Asks a question" : "Needs approval"
  if (status === "idle" && unseen) return "Finished"
  return statusLabel(status)
}

export const statusTone = ({
  archivedAt,
  status,
  waitingFor,
}: Pick<Session, "archivedAt" | "status" | "waitingFor">) => {
  if (archivedAt !== null) return "faint"
  if (status === "waiting") return waitingFor === "question" ? "question" : "attention"
  return status === "failed" ? "danger" : "faint"
}
