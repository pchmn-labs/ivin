import { useRef, useState } from "react"
import {
  defineUi,
  ErrorMessage,
  LineSheet,
  LineSheetRow,
  SessionMark,
  Text,
  useOpenTab,
  useParentSession,
  useRestoreSession,
  useSessions,
  useTellParent,
  type Session,
  type SlotProps,
  waitingTone,
} from "@ivin/plugin-api/ui"
import {
  countText,
  familyOf,
  needsYouText,
  statusText,
  statusTone,
  waitingFirst,
  type Relative,
} from "./rules/family.ts"

// By session, so a session switch does not fold the list back.
const unfolded = new Set<string>()

// Each wait has a fold of its own, folded at first: the approval or the question gets the room.
const foldKey = ({ id, status, statusChangedAt }: Session) =>
  status === "waiting" ? `${id}:waiting:${statusChangedAt.epochMilliseconds}` : id

const useFold = (session: Session) => {
  const [, redraw] = useState(0)
  const key = foldKey(session)
  const setOpen = (open: boolean) => {
    if (open) unfolded.add(key)
    else unfolded.delete(key)
    redraw((count) => count + 1)
  }
  return [unfolded.has(key), setOpen] as const
}

const useOpenRelative = () => {
  const openTab = useOpenTab()
  const restore = useRestoreSession()
  const restoring = useRef(false)
  const [failure, setFailure] = useState<{ sessionId: string; message: string } | null>(null)
  const open = async ({ session }: Relative) => {
    if (session.archivedAt === null) return openTab(session.id)
    if (restoring.current) return
    restoring.current = true
    setFailure(null)
    const problem = await restore(session)
    restoring.current = false
    if (problem === null) openTab(session.id)
    else setFailure({ sessionId: session.id, message: problem })
  }
  return { open: (relative: Relative) => void open(relative), failure }
}

function Mark({ session }: { session: Session }) {
  return (
    <SessionMark
      status={session.status}
      waitingFor={session.waitingFor}
      harness={session.harness}
      sessionId={session.id}
      unseen={session.unseen}
      tasks={session.backgroundTasks}
    />
  )
}

const markOf = ({ session }: Relative) => ({
  id: session.id,
  mark: <Mark session={session} />,
  muted: session.archivedAt !== null,
})

function Status({ session }: { session: Session }) {
  return (
    <Text size="xs" tone={statusTone(session)}>
      {statusText(session)}
    </Text>
  )
}

function FamilyLine({ session }: SlotProps["composer.above"]) {
  const parent = useParentSession(session.id)
  // Until its first message, the composer's own sheet names the parent.
  const isNamedBelow = useTellParent(session.id) !== null
  const family = familyOf(session.id, isNamedBelow ? undefined : parent, useSessions())
  const [open, setOpen] = useFold(session)
  const { open: openRelative, failure } = useOpenRelative()
  if (family.length === 0) return null
  // Restored or deleted from elsewhere since, the session the failure is about no longer needs it.
  const showsFailure = family.some(
    ({ session: { id, archivedAt } }) => id === failure?.sessionId && archivedAt !== null,
  )
  const only = family.length === 1 ? family[0] : undefined
  const attention = needsYouText(family)
  const attentionTone = waitingTone(family.map(({ session }) => session))
  const shared = {
    icon: "chats",
    label: countText(family),
    marks: waitingFirst(family).map(markOf),
    "data-testid": "child-sessions-line",
    ...(failure !== null && showsFailure && { below: <ErrorMessage message={failure.message} /> }),
  } as const
  if (only !== undefined)
    return (
      <LineSheet
        {...shared}
        title={only.session.title}
        meta={<Status session={only.session} />}
        onSelect={() => openRelative(only)}
      />
    )
  return (
    <LineSheet
      {...shared}
      {...(attention !== undefined && { attention })}
      {...(attentionTone !== undefined && { attentionTone })}
      open={open}
      onOpenChange={setOpen}
    >
      {family.map((relative) => (
        <LineSheetRow
          key={relative.session.id}
          mark={<Mark session={relative.session} />}
          muted={relative.session.archivedAt !== null}
          title={relative.session.title}
          meta={
            <>
              {relative.role === "parent" && "Parent · "}
              <Status session={relative.session} />
            </>
          }
          onSelect={() => openRelative(relative)}
          data-testid="child-sessions-row"
        />
      ))}
    </LineSheet>
  )
}

export const activate = defineUi((ctx) => {
  // After the approval and the questions, so the sheet that asks stays on top.
  ctx.slots.add("composer.above", FamilyLine, { name: "line", order: 10 })
})
