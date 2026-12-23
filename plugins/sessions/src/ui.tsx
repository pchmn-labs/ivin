import { useState } from "react"
import {
  ErrorMessage,
  IconButton,
  ListRow,
  ListSection,
  Menu,
  SessionCardTrigger,
  SessionMark,
  Slot,
  Stack,
  TabGroup,
  TextField,
  defineUi,
  keyOfTab,
  tabSegments,
  useOpenTab,
  useProjects,
  useKeyHint,
  useRenameSession,
  useRunCommand,
  useSelectedSessionId,
  useSessionActions,
  useSessions,
  useTabGroupMenu,
  useTabGroups,
  useTabs,
  useTabsReorder,
  useSessionListStatus,
  type MenuItem,
  type ReorderItem,
  type Session,
  type SessionTab,
  type Tab,
} from "@ivin/plugin-api/ui"
import { openSessionTabs } from "./rules/open-session-tabs.ts"

function SessionRow({
  session,
  tab,
  selected,
  reorder,
}: {
  session: Session
  tab: SessionTab
  selected: boolean
  reorder: ReorderItem
}) {
  const openTab = useOpenTab()
  const { rename, failure: renameFailure } = useRenameSession(session)
  const [draft, setDraft] = useState<string | null>(null)
  const actions = useSessionActions(session)
  const groupItems = useTabGroupMenu(tab)

  const menu: ReadonlyArray<MenuItem> = [
    { label: "Rename", onSelect: () => setDraft(session.title) },
    "separator",
    ...actions.items,
    "separator",
    ...groupItems,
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
  const open = openSessionTabs(inProject, tabs)
  const openTabs = open.map(({ tab }) => tab)
  const segments = tabSegments(openTabs, useTabGroups())
  const runCommand = useRunCommand()
  const goToHint = useKeyHint("Go to session", "session.goTo")
  const reorder = useTabsReorder({ axis: "y", tabs: openTabs, foldedTabs: false })
  const drawRow = (tab: Tab) => {
    const row = open.find((each) => each.tab === tab)
    return row === undefined ? null : (
      <SessionRow
        key={keyOfTab(tab)}
        {...row}
        selected={row.session.id === selectedSessionId}
        reorder={reorder.tab(tab)}
      />
    )
  }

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
          {segments.map((segment) =>
            "tab" in segment ? (
              drawRow(segment.tab)
            ) : (
              <TabGroup
                key={segment.group.id}
                group={segment.group}
                look="list"
                reorder={reorder.group(segment.group)}
              >
                {segment.tabs.map(drawRow)}
              </TabGroup>
            ),
          )}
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
