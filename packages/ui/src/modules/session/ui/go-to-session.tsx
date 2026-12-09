import { useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react"
import { rankNames } from "@ivin/plugin-api/ui"
import { Exit } from "effect"
import { AsyncResult } from "effect/reactivity"
import { useMemo, useState } from "react"
import { ErrorMessage } from "../../../core/components/error-message/error-message.tsx"
import { QuickPick } from "../../../core/components/quick-pick/quick-pick.tsx"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { useCommandHandler } from "../../command/hooks/use-command-handler.ts"
import { openTabAtom } from "../../tab/atoms/open-tab.ts"
import { sessionsOf } from "../atoms/list-sessions.ts"
import { SessionMark } from "./session-mark.tsx"

const LABEL = "Go to session"

export function GoToSession({ projectPath }: { projectPath: string | null }) {
  const [open, setOpen] = useState(false)
  // Mounted at the first opening, so the session feed does not render it before.
  const [seen, setSeen] = useState(false)
  const [query, setQuery] = useState("")
  useCommandHandler(
    "session.goTo",
    () => {
      setQuery("")
      setSeen(true)
      setOpen(true)
    },
    projectPath !== null,
  )
  if (projectPath === null || !seen) return null
  return (
    <SessionPick
      projectPath={projectPath}
      open={open}
      onOpenChange={setOpen}
      query={query}
      onQueryChange={setQuery}
    />
  )
}

function SessionPick({
  projectPath,
  open,
  onOpenChange,
  query,
  onQueryChange,
}: {
  projectPath: string
  open: boolean
  onOpenChange: (open: boolean) => void
  query: string
  onQueryChange: (query: string) => void
}) {
  const sessions = sessionsOf(projectPath)
  const listed = useAtomValue(sessions.items)
  const archiving = useAtomValue(sessions.archiving)
  const status = useAtomValue(sessions.status)
  const retry = useAtomRefresh(sessions.status)
  const openTab = useAtomSet(openTabAtom, { mode: "promiseExit" })
  const ranked = useMemo(
    () =>
      rankNames(
        listed.filter((session) => !archiving.includes(session.id)),
        (session) => session.title,
        query,
      ),
    [listed, archiving, query],
  )
  const items = ranked.map(({ item: session, match }) => ({
    id: session.id,
    label: session.title,
    match,
    leading: (
      <SessionMark
        status={session.status}
        harness={session.harness}
        waitingFor={session.waitingFor}
      />
    ),
  }))
  const pick = async (sessionId: string) => {
    onOpenChange(false)
    const exit = await openTab({ sessionId })
    if (Exit.isFailure(exit))
      notify({
        message: "The session could not be shown.",
        action: { label: "Retry", onClick: () => void pick(sessionId) },
      })
  }
  const failed = status !== undefined && AsyncResult.isFailure(status) && !status.waiting
  const message = failed ? (
    <ErrorMessage message="The sessions could not be listed." onRetry={retry} />
  ) : items.length > 0 ? undefined : query.trim() !== "" ? (
    `No session matches “${query.trim()}”.`
  ) : status === undefined || !AsyncResult.isSuccess(status) ? (
    "Listing sessions…"
  ) : (
    "No session in this project yet."
  )
  return (
    <QuickPick
      open={open}
      onOpenChange={onOpenChange}
      label={LABEL}
      placeholder="Go to a session"
      query={query}
      onQueryChange={onQueryChange}
      items={items}
      onPick={(id) => void pick(id)}
      {...(message !== undefined && { message })}
    />
  )
}
