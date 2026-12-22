import { useState } from "react"
import {
  Disclosure,
  ErrorMessage,
  IconButton,
  ListRow,
  Menu,
  SessionCardTrigger,
  SessionMark,
  Slot,
  Stack,
  defineUi,
  useAllSessionsActions,
  useOpenTab,
  useProjects,
  useSessionActions,
  useSessions,
  useTabs,
} from "@ivin/plugin-api/ui"
import type { Session } from "@ivin/plugin-api/ui"
import { inactiveSessions } from "./rules/inactive-sessions.ts"

const INITIAL_LIMIT = 5

function InactiveSession({ session }: { session: Session }) {
  const openTab = useOpenTab()
  const actions = useSessionActions(session)
  return (
    <SessionCardTrigger session={session} place="row">
      <ListRow
        data-testid="inactive-session"
        muted
        attention={session.status === "waiting"}
        onSelect={() => openTab(session.id)}
        leading={
          <SessionMark
            status={session.status}
            waitingFor={session.waitingFor}
            harness={session.harness}
            projectPath={session.projectPath}
            sessionId={session.id}
            unseen={session.unseen}
            tasks={session.backgroundTasks}
          />
        }
        title={session.title}
        subtitleMeta={<Slot slot="session.badge" props={{ session }} />}
        actions={
          <Menu
            align="end"
            trigger={
              <IconButton icon="ellipsis" label={`Actions for ${session.title}`} size="sm" />
            }
            items={actions.items}
          />
        }
        contextMenu={actions.items}
        {...(actions.failure !== null && { below: <ErrorMessage message={actions.failure} /> })}
      />
    </SessionCardTrigger>
  )
}

function InactiveSessions() {
  const selectedPath = useProjects().selectedPath
  const sessions = inactiveSessions(useSessions(), useTabs(), selectedPath)
  const actions = useAllSessionsActions(sessions)
  const [expandedProject, setExpandedProject] = useState<string | null>(null)
  if (sessions.length === 0) return null
  const hasMore = sessions.length > INITIAL_LIMIT
  const expanded = hasMore && expandedProject === selectedPath
  const visible = expanded ? sessions : sessions.slice(0, INITIAL_LIMIT)
  const remaining = sessions.length - visible.length
  return (
    <Disclosure
      data-testid="inactive-sessions"
      variant="section"
      defaultOpen
      actions={
        <Menu
          align="end"
          trigger={
            <IconButton icon="ellipsis" label="Actions for the inactive sessions" size="sm" />
          }
          items={actions.items}
        />
      }
      summary={
        <span>
          Inactive sessions · <span>{sessions.length}</span>
        </span>
      }
    >
      <Stack as="ul" gap={0}>
        {visible.map((session) => (
          <Stack as="li" key={session.id}>
            <InactiveSession session={session} />
          </Stack>
        ))}
      </Stack>
      {hasMore && (
        <button
          type="button"
          className="inactive-show-more"
          onClick={() => setExpandedProject(expanded ? null : selectedPath)}
        >
          {expanded ? "Show fewer" : `Show ${remaining} more`}
        </button>
      )}
    </Disclosure>
  )
}

export const activate = defineUi((ctx) => {
  ctx.slots.add("sidebar.section", InactiveSessions, { name: "section" })
})
