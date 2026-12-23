import { useAtom, useAtomValue } from "@effect/atom-react"
import { TAB_GROUP_COLORS, type TabGroupColor } from "@ivin/contracts/tab-groups"
import { ContextMenu, TextField, type CoreMenuItem } from "@ivin/kit"
import type { ReorderItem, TabGroupProps } from "@ivin/plugin-api/ui"
import { useEffect, useRef, useState } from "react"
import { TabGroupHeading, TabGroupName } from "../../../core/components/tab-group/tab-group.tsx"
import { sessionsOf } from "../../session/atoms/list-sessions.ts"
import { SessionMark } from "../../session/ui/session-mark.tsx"
import { renamingGroupAtom, type GroupPlace } from "../atoms/renaming-group.ts"
import { tabsOf } from "../atoms/list-tabs.ts"
import { useGroupActions } from "../hooks/use-group-actions.ts"

type Group = TabGroupProps["group"]

const COLOR_NAMES: Record<TabGroupColor, string> = {
  blue: "Blue",
  purple: "Purple",
  teal: "Teal",
  green: "Green",
  brown: "Brown",
}

const MARKS_SHOWN = 4

const projectOf = (group: Group) => group.tabs[0]?.projectPath ?? ""

const useGroupMenu = (group: Group, place: GroupPlace): ReadonlyArray<CoreMenuItem> => {
  const actions = useGroupActions(projectOf(group), place)
  const { id } = group
  return [
    { label: "New session in group", onSelect: () => actions.startSessionIn(group) },
    { label: "Rename", onSelect: () => actions.rename(id) },
    "separator",
    { heading: "Color" },
    ...TAB_GROUP_COLORS.map((color) => ({
      label: COLOR_NAMES[color],
      leading: <span className="iv-tab-group__swatch" data-group-color={color} aria-hidden />,
      checked: group.color === color,
      onSelect: () => actions.setColor(id, color),
    })),
    "separator",
    { label: "Ungroup", onSelect: () => actions.ungroup(id) },
    { label: "Close group", onSelect: () => actions.close(id) },
  ]
}

function NameField({ group, onEnd }: { group: Group; onEnd: (name: string | null) => void }) {
  const [draft, setDraft] = useState(group.name)
  return (
    <TextField
      label="Group name"
      size="sm"
      className="iv-tab-group__field"
      autoFocus
      value={draft}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => onEnd(draft)}
      onKeyDown={(event) => {
        // The tab list moves between its tabs with the arrow keys.
        event.stopPropagation()
        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
          // The focus goes back to the name, which the same key press would fold.
          event.preventDefault()
          onEnd(draft)
        }
        if (event.key === "Escape") onEnd(null)
      }}
    />
  )
}

// The name of a group with its fold and its menu, whichever place draws it.
const useGroupName = (group: Group, place: GroupPlace) => {
  const [renaming, setRenaming] = useAtom(renamingGroupAtom)
  const { fold, setName } = useGroupActions(projectOf(group), place)
  const button = useRef<HTMLButtonElement>(null)
  const active = renaming?.groupId === group.id && renaming.place === place
  const wasActive = useRef(false)
  useEffect(() => {
    if (wasActive.current && !active && document.activeElement === document.body)
      // Typing the name would otherwise draw the focus ring on it.
      button.current?.focus({ focusVisible: false })
    wasActive.current = active
  }, [active])
  const end = (typed: string | null) => {
    setRenaming(null)
    const name = typed?.trim()
    if (name && name !== group.name) setName(group.id, name)
  }
  return {
    name: group.name,
    folded: group.folded,
    onFold: (folded: boolean) => fold(group.id, folded),
    button,
    field: active ? <NameField group={group} onEnd={end} /> : null,
  }
}

function BarName({ group, reorder }: { group: Group; reorder: ReorderItem | undefined }) {
  const items = useGroupMenu(group, "bar")
  const name = useGroupName(group, "bar")
  return (
    <ContextMenu items={items}>
      <TabGroupName {...reorder} {...name} />
    </ContextMenu>
  )
}

function TabMark({ projectPath, sessionId }: { projectPath: string; sessionId: string }) {
  const session = useAtomValue(sessionsOf(projectPath).item(sessionId))
  if (!session) return null
  return (
    <SessionMark
      status={session.status}
      waitingFor={session.waitingFor}
      harness={session.harness}
      projectPath={session.projectPath}
      sessionId={session.id}
      unseen={session.unseen}
      tasks={session.backgroundTasks}
    />
  )
}

function ListHeading({ group, reorder }: { group: Group; reorder: ReorderItem | undefined }) {
  const projectPath = projectOf(group)
  const items = useGroupMenu(group, "list")
  const name = useGroupName(group, "list")
  const { selectedSessionId } = useAtomValue(tabsOf(projectPath).value)
  const sessionIds = group.tabs.flatMap((tab) => ("sessionId" in tab ? [tab.sessionId] : []))
  const more = sessionIds.length - MARKS_SHOWN
  const end = group.folded ? (
    <span className="iv-tab-group__marks">
      {sessionIds.slice(0, MARKS_SHOWN).map((sessionId) => (
        <TabMark key={sessionId} projectPath={projectPath} sessionId={sessionId} />
      ))}
      {more > 0 && <span className="iv-tab-group__count">+{more}</span>}
    </span>
  ) : (
    <span className="iv-tab-group__count">{sessionIds.length}</span>
  )
  return (
    <ContextMenu items={items}>
      <TabGroupHeading
        {...reorder}
        {...name}
        menu={items}
        end={end}
        selected={group.folded && sessionIds.some((id) => id === selectedSessionId)}
      />
    </ContextMenu>
  )
}

export function TabGroup({ group, look, reorder, children }: TabGroupProps) {
  const frame = {
    ...reorder?.frame,
    className: "iv-tab-group",
    "data-testid": "tab-group",
    "data-look": look,
    "data-group-color": group.color,
  }
  if (look === "bar")
    return (
      <div {...frame} role="presentation">
        <BarName group={group} reorder={reorder?.name} />
        {children}
      </div>
    )
  return (
    <li {...frame}>
      <ListHeading group={group} reorder={reorder?.name} />
      {!group.folded && <ul className="iv-tab-group__rows">{children}</ul>}
    </li>
  )
}
