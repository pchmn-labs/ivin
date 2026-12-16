import { useState } from "react"
import {
  ErrorMessage,
  IconButton,
  ListRow,
  ListSection,
  Menu,
  RelativeTime,
  SessionLocation,
  SessionCardTrigger,
  SessionMark,
  Slot,
  Stack,
  TextField,
  defineUi,
  useDragReorder,
  useMoveTab,
  useOpenTab,
  useProjects,
  useKeyHint,
  useRenameSession,
  useRunCommand,
  useSelectedSessionId,
  useSessionActions,
  useSessionLocation,
  useSessions,
  useTabs,
  useSessionListStatus,
  type MenuItem,
  type ReorderItem,
  type Session,
} from "@ivin/plugin-api/ui"
import { openSessions } from "./rules/open-sessions.ts"

function SessionRow({
  session,
  selected,
  reorder,
}: {
  session: Session
  selected: boolean
  reorder: ReorderItem
}) {
  const openTab = useOpenTab()
  const { rename, failure: renameFailure } = useRenameSession(session)
  const [draft, setDraft] = useState<string | null>(null)
  const location = useSessionLocation(session)
  const actions = useSessionActions(session)

  const menu: ReadonlyArray<MenuItem> = [
    { label: "Rename", onSelect: () => setDraft(session.title) },
    "separator",
    ...actions.items,
  ]

  const commit = () => {
    const title = draft?.trim()
    if (title && title !== session.title) rename(title)
    setDraft(null)
  }

  const below =
    actions.failure !== null ? (
      <ErrorMessage message={actions.failure} />
    ) : renameFailure ? (
      <ErrorMessage {...renameFailure} />
    ) : null

  if (draft !== null) {
    return (
      <Stack as="li" data-testid="session-item">
        <TextField
          label="Session title"
          autoFocus
          value={draft}
          onChange={setDraft}
          onBlur={commit}
          onSubmit={commit}
          onEscape={() => setDraft(null)}
        />
      </Stack>
    )
  }

  return (
    <Stack as="li" reorder={reorder}>
      <SessionCardTrigger session={session} place="row">
        <ListRow
          data-testid="session-item"
          selected={selected}
          attention={session.status === "waiting"}
          aria-current={selected}
          onSelect={() => openTab(session.id)}
          leading={
            <span data-testid="session-status">
              <SessionMark
                status={session.status}
                waitingFor={session.waitingFor}
                harness={session.harness}
                projectPath={session.projectPath}
                sessionId={session.id}
                unseen={session.unseen}
                tasks={session.backgroundTasks}
              />
            </span>
          }
          title={<span data-testid="session-title">{session.title}</span>}
          {...(location.kind !== "folder" && {
            subtitle: <SessionLocation location={location} compact />,
          })}
          meta={<RelativeTime at={session.lastActivityAt} />}
          subtitleMeta={<Slot slot="session.badge" props={{ session }} />}
          actions={
            <Menu
              align="end"
              trigger={<IconButton icon="ellipsis" label="Session actions" size="sm" />}
              items={menu}
            />
          }
          contextMenu={menu}
          {...(below && { below })}
        />
      </SessionCardTrigger>
    </Stack>
  )
}

function SessionsPanel() {
  const { selectedPath } = useProjects()
  const sessions = useSessions()
  const tabs = useTabs()
  const { loaded: tabsLoaded, failed, retry } = useSessionListStatus()
  const selectedSessionId = useSelectedSessionId()
  const inProject = sessions.filter((session) => session.projectPath === selectedPath)
  const open = openSessions(inProject, tabs)
  const moveTab = useMoveTab()
  const runCommand = useRunCommand()
  const goToHint = useKeyHint("Go to session", "session.goTo")
  const reorder = useDragReorder({
    axis: "y",
    keys: open.map((session) => session.id),
    onMove: (moved, target, placement) => {
      const tabOf = (id: string) => tabs.find((tab) => "sessionId" in tab && tab.sessionId === id)
      const [movedTab, targetTab] = [tabOf(moved), tabOf(target)]
      if (movedTab && targetTab) moveTab(movedTab, targetTab, placement)
    },
  })

  return (
    <Stack as="nav" aria-label="Sessions" direction="column">
      {failed && (
        <ErrorMessage
          message={
            open.length === 0 ? "The sessions could not be loaded." : "Sessions may be out of date."
          }
          onRetry={retry}
        />
      )}
      {/* Shown with no open session too, as its heading holds Go to session. */}
      {(open.length > 0 || !failed) && (
        <ListSection
          label="Sessions"
          {...(open.length > 0 && { count: open.length })}
          loading={open.length === 0 && (!tabsLoaded || tabs.length > 0)}
          actions={
            <IconButton
              icon="search"
              label="Go to session"
              tooltip={goToHint}
              size="sm"
              onClick={() => runCommand("session.goTo")}
            />
          }
        >
          {open.map((session) => (
            <SessionRow
              key={session.id}
              session={session}
              selected={session.id === selectedSessionId}
              reorder={reorder.item(session.id)}
            />
          ))}
        </ListSection>
      )}
      <Slot slot="sidebar.section" props={{}} />
    </Stack>
  )
}

export const activate = defineUi((ctx) => {
  ctx.slots.add("sidebar.panel", SessionsPanel, {
    name: "panel",
    title: "Sessions",
    order: -3,
    icon: "chats",
    command: "sidebar.showSessions",
  })
})
