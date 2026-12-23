import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { Icon } from "@ivin/kit"
import type { Session, UiPlugin } from "@ivin/plugin-api/ui"
import { useState } from "react"
import "../src/core/components/action-sheet/action-sheet.css"
import { foldOf, setFoldAtom } from "../src/modules/transcript/atoms/folds.ts"
import { LiveDot } from "../src/modules/transcript/ui/turn-work.tsx"
import { CASES } from "./cases.ts"
import {
  countText,
  FamilyRow,
  Mark,
  NeedsYou,
  statusText,
  useFamily,
  useOpenRelative,
  waitingCount,
  type Relative,
} from "./family.tsx"
import "./variants.css"

export interface Variant {
  readonly name: string
  // Adds the variant to the app, as a plugin does.
  readonly activate: UiPlugin
}

const urgency = ({ session, role }: Relative) =>
  role === "parent" ? 0 : session.status === "waiting" ? 1 : 2
const waitingFirst = (family: ReadonlyArray<Relative>) =>
  family.toSorted((a, b) => urgency(a) - urgency(b))

// The real tasks sheet's fold, whose own line the styles hide.
const useTasksFold = ({ id: sessionId, status, statusChangedAt }: Session) => {
  const key =
    status === "waiting"
      ? `background-tasks:waiting:${statusChangedAt.epochMilliseconds}`
      : "background-tasks"
  const open = useAtomValue(foldOf(sessionId)(key)) ?? false
  const setFold = useAtomSet(setFoldAtom)
  return [open, (next: boolean) => setFold({ sessionId, key, open: next })] as const
}

// What starts both lines: the tasks' dot, an icon for each kind, or nothing.
type Lead = "dot" | "icon" | "none"

function LeadSlot({ lead, icon, live }: { lead: Lead; icon: "chats" | "stack"; live: boolean }) {
  if (lead === "none") return null
  return (
    <span className="family-lead">
      {lead === "icon" ? (
        <Icon name={icon} size={14} />
      ) : live ? (
        <LiveDot quiet />
      ) : (
        <span className="family-dot" />
      )}
    </span>
  )
}

function Chevron({ open }: { open: boolean }) {
  return (
    <span className="family-chevron family-chevron--end" data-open={open || undefined}>
      <Icon name="chevron-right" size={12} />
    </span>
  )
}

const isLive = ({ session }: Relative) =>
  ["working", "preparing_worktree", "in_background"].includes(session.status)

// One session needs no list: the line names it, after the same words as a count.
function OneLine({ relative, lead }: { relative: Relative; lead: Lead }) {
  const open = useOpenRelative()
  const { session, role } = relative
  return (
    <button type="button" className="family-row" onClick={() => open(relative)}>
      <LeadSlot lead={lead} icon="chats" live={isLive(relative)} />
      <span className="family-label">{role === "parent" ? "Parent session" : "Child session"}</span>
      <Mark session={session} />
      <span className="family-title" title={session.title}>
        {session.title}
      </span>
      <span className="family-meta">
        <span data-status={session.archivedAt === null ? session.status : undefined}>
          {statusText(session)}
        </span>
      </span>
    </button>
  )
}

const SHOWN = 6

function CountLine({
  family,
  lead,
  open,
  onToggle,
}: {
  family: ReadonlyArray<Relative>
  lead: Lead
  open: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      className="family-head"
      aria-expanded={open}
      data-family-toggle
      onClick={onToggle}
    >
      <LeadSlot lead={lead} icon="chats" live={family.some(isLive)} />
      {countText(family)}
      {!open && (
        <span className="family-marks">
          {waitingFirst(family)
            .slice(0, SHOWN)
            .map(({ session }) => (
              <Mark key={session.id} session={session} />
            ))}
          {family.length > SHOWN && <span className="family-more">+{family.length - SHOWN}</span>}
        </span>
      )}
      {!open && <NeedsYou count={waitingCount(family)} />}
      <Chevron open={open} />
    </button>
  )
}

const taskIcon = (kind: Session["backgroundTasks"][number]["kind"]) =>
  kind === "agent" ? "robot" : "terminal"

// The tasks' line drawn as the sessions' one; the real sheet still draws the open list.
function TasksLine({ session, lead }: { session: Session; lead: Lead }) {
  const [open, setOpen] = useTasksFold(session)
  const tasks = session.backgroundTasks
  const only = tasks.length === 1 ? tasks[0] : undefined
  return (
    <button
      type="button"
      className="family-head"
      aria-expanded={open}
      data-tasks-toggle
      onClick={() => setOpen(!open)}
    >
      <LeadSlot lead={lead} icon="stack" live />
      <span className={only === undefined ? undefined : "family-label"}>
        {tasks.length} background {tasks.length === 1 ? "task" : "tasks"}
      </span>
      {!open && only !== undefined && (
        <>
          <span className="family-mark family-task-icon">
            <Icon name={taskIcon(only.kind)} size={14} />
          </span>
          <span className="family-title family-task-title">{only.description}</span>
        </>
      )}
      {!open && only === undefined && (
        <span className="family-marks">
          {tasks.slice(0, SHOWN).map(({ taskId, kind }) => (
            <span key={taskId} className="family-mark family-task-icon">
              <Icon name={taskIcon(kind)} size={14} />
            </span>
          ))}
          {tasks.length > SHOWN && <span className="family-more">+{tasks.length - SHOWN}</span>}
        </span>
      )}
      <Chevron open={open} />
    </button>
  )
}

function List({ family }: { family: ReadonlyArray<Relative> }) {
  return (
    <div className="family-list">
      {family.map((relative) => (
        <FamilyRow
          key={relative.session.id}
          relative={relative}
          named={relative.role === "parent"}
        />
      ))}
    </div>
  )
}

// The sessions' line over the tasks' one. `ownTasks`: also draws the tasks' line, the same way.
function Lines({ session, lead, ownTasks }: { session: Session; lead: Lead; ownTasks: boolean }) {
  const family = useFamily(session.id)
  const [open, setOpen] = useState(false)
  const only = family.length === 1 ? family[0] : undefined
  const withTasks = ownTasks && session.backgroundTasks.length > 0
  return (
    <>
      {family.length > 0 && (
        <div
          className="iv-action-sheet family-sheet"
          data-tone="neutral"
          role="group"
          aria-label="Parent and child sessions"
        >
          {only !== undefined ? (
            <OneLine relative={only} lead={lead} />
          ) : (
            <CountLine family={family} lead={lead} open={open} onToggle={() => setOpen(!open)} />
          )}
          {open && only === undefined && <List family={family} />}
        </div>
      )}
      {withTasks && (
        <div
          className="iv-action-sheet family-sheet"
          data-tone="neutral"
          data-with-tasks
          role="group"
          aria-label="Background tasks"
        >
          <TasksLine session={session} lead={lead} />
        </div>
      )}
    </>
  )
}

function OtherCard() {
  return (
    <section className="family-card other-card">
      <Icon name="puzzle-piece" size={14} />
      <span className="family-title">Preview deployed from fix/empty-order-list</span>
      <span className="family-meta">2 min ago</span>
    </section>
  )
}

const shown = new URLSearchParams(location.search).get("case")
const withOther = CASES.find(({ id }) => id === shown)?.otherCard === true

const variant = (name: string, add: UiPlugin): Variant => ({
  name,
  activate: (ctx) => {
    if (withOther) ctx.slots.add("transcript.bottom", OtherCard, { name: "other", order: -1 })
    return add(ctx)
  },
})

// After the approval, so the sheet that asks stays on top.
const lines = (name: string, lead: Lead, ownTasks: boolean) =>
  variant(name, (ctx) =>
    ctx.slots.add(
      "composer.above",
      ({ session }) => <Lines session={session} lead={lead} ownTasks={ownTasks} />,
      { name: "family", order: 10 },
    ),
  )

export const VARIANTS: ReadonlyArray<Variant> = [
  lines("Same dot", "dot", false),
  lines("Icons", "icon", true),
  lines("Text first", "none", true),
]
