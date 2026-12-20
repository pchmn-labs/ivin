import { RegistryContext, useAtom, useAtomSet, useAtomValue } from "@effect/atom-react"
import type { CommandChoices } from "@ivin/plugin-api/ui"
import type { Session } from "@ivin/contracts/session"
import { Exit } from "effect"
import { AsyncResult } from "effect/reactivity"
import { useContext, useEffect, useMemo, useRef, useState } from "react"
import { ErrorMessage, IconButton, Icon, Pill, RelativeTime } from "@ivin/kit"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import {
  QuickPick,
  type CoreQuickPickItem,
} from "../../../core/components/quick-pick/quick-pick.tsx"
import { focusAreas } from "../../keybinding/adapters/focus-areas.ts"
import { isMac } from "../../keybinding/adapters/platform.ts"
import { useCommandKeys } from "../../keybinding/hooks/use-key-hint.ts"
import { formatKey } from "../../keybinding/rules/key.ts"
import { selectedProjectAtom } from "../../project/atoms/selected-project.ts"
import { reportPluginFailureAtom } from "../../plugin/atoms/report-plugin-failure.ts"
import { openSessionListsAtom, type OpenSessionList } from "../../session/atoms/open-sessions.ts"
import { sessionsOf } from "../../session/atoms/list-sessions.ts"
import { sessionHistoryAtom } from "../../session/atoms/session-history.ts"
import { SessionMark } from "../../session/ui/session-mark.tsx"
import { selectedSessionIdAtom } from "../../tab/atoms/selected-session-id.ts"
import { Atom } from "effect/reactivity"
import { openTabAtom } from "../../tab/atoms/open-tab.ts"
import { tabsOf } from "../../tab/atoms/list-tabs.ts"
import { Slot } from "../../../app/slot-renderer.tsx"
import { commandsAtom, recentCommandsAtom } from "../atoms/commands.ts"
import { handlerOf, runCommand, runCommandChoice } from "../atoms/run-command.ts"
import { useCommandHandler } from "../hooks/use-command-handler.ts"
import type { Command } from "../rules/command.ts"
import {
  choiceRows,
  COMMAND_MATCH_LIMIT,
  focusGroup,
  paletteChips,
  paletteRows,
  rankedSessions,
  recentSessions,
  RECENT_SESSION_COUNT,
  recordRecent,
  scopeSessions,
  SESSION_MATCH_LIMIT,
  visibleSessions,
  widenScope,
  type PaletteRow,
  type PaletteScope,
} from "../rules/palette.ts"
import "./command-palette.css"

interface Listed {
  readonly command: Command
  readonly choices: CommandChoices | null
}

interface Opening {
  readonly listed: ReadonlyArray<Listed>
  readonly focused: string | null
  readonly returnTo: HTMLElement | null
  readonly scope: PaletteScope
}

const SESSION_PREFIX = "session:"
const sessionRowId = (sessionId: string) => `${SESSION_PREFIX}${sessionId}`

interface SessionOption {
  readonly session: Session
  readonly match: ReadonlyArray<number>
  readonly caption?: { readonly label: string }
}

const NO_SESSION_OPTIONS: ReadonlyArray<SessionOption> = []
const NO_COMMAND_OPTIONS: ReadonlyArray<PaletteRow> = []
const NO_CHOICES: ReturnType<typeof choiceRows> = []
const NO_LISTS: ReadonlyArray<OpenSessionList> = []

const CLOSE_DELAY_MS = 180

const CHOICE_HINTS = [
  { key: "↑↓", label: "Move" },
  { key: "↵", label: "Pick" },
  { key: "Esc", label: "Back" },
]

const hasFailed = (status: AsyncResult.AsyncResult<unknown, unknown> | undefined) =>
  status !== undefined && AsyncResult.isFailure(status) && !status.waiting

export function CommandPalette() {
  const registry = useContext(RegistryContext)
  const selectedProject = useAtomValue(selectedProjectAtom)
  const [opening, setOpening] = useState<Opening | null>(null)
  const [open, setOpen] = useState(false)
  const openRef = useRef(false)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(closeTimer.current), [])

  const openWith = (scope: PaletteScope) => {
    if (openRef.current) return
    openRef.current = true
    clearTimeout(closeTimer.current)
    const listed = registry.get(commandsAtom).flatMap((command): Array<Listed> => {
      if (command.hideInPalette === true) return []
      const handler = handlerOf(registry, command.id)
      if (handler === undefined) return []
      if (handler.choices === undefined) return [{ command, choices: null }]
      try {
        const choices = handler.choices()
        return choices === null ? [] : [{ command, choices }]
      } catch (error) {
        const reason = `Its command ${command.id} threw while listing its choices: ${error instanceof Error ? error.message : String(error)}`
        if (command.pluginId !== null)
          registry.set(reportPluginFailureAtom, { id: command.pluginId, reason })
        else console.error(reason, error)
        return []
      }
    })
    const active = document.activeElement
    setOpening({
      listed,
      focused: focusGroup(focusAreas()),
      returnTo: active instanceof HTMLElement && active !== document.body ? active : null,
      scope,
    })
    setOpen(true)
  }

  useCommandHandler("palette.open", () => openWith({ kind: "commands" }))
  useCommandHandler("session.goTo", () =>
    openWith({ kind: "sessions", projectPath: selectedProject?.path ?? null }),
  )

  const close = (then?: () => void) => {
    openRef.current = false
    setOpen(false)
    if (opening?.returnTo?.isConnected === true) opening.returnTo.focus()
    // Unmounts after the popup's closing transition, so its feeds stop while closed.
    closeTimer.current = setTimeout(() => setOpening(null), CLOSE_DELAY_MS)
    then?.()
  }

  if (opening === null) return null
  return <Palette open={open} opening={opening} close={close} />
}

const openTabSessionIdsAtom = Atom.readable((get) => {
  const ids = new Set<string>()
  for (const list of get(openSessionListsAtom)) {
    for (const tab of get(tabsOf(list.project.path).sessionTabs)) ids.add(tab.sessionId)
  }
  return ids
})

function Palette({
  open,
  opening,
  close,
}: {
  open: boolean
  opening: Opening
  close: (then?: () => void) => void
}) {
  const registry = useContext(RegistryContext)
  const [recent, setRecent] = useAtom(recentCommandsAtom)
  const keys = useCommandKeys()
  const lists = useAtomValue(openSessionListsAtom)
  const openTabIds = useAtomValue(openTabSessionIdsAtom)
  const history = useAtomValue(sessionHistoryAtom)
  const selectedProject = useAtomValue(selectedProjectAtom)
  const input = useRef<HTMLInputElement>(null)
  const openTab = useAtomSet(openTabAtom, { mode: "promiseExit" })
  const [query, setQuery] = useState("")
  const [scope, setScope] = useState(opening.scope)
  const [step, setStep] = useState<{ command: Command; choices: CommandChoices } | null>(null)
  const [highlight, setHighlight] = useState<string | undefined>(undefined)
  const [highlightedId, setHighlightedId] = useState<string | undefined>(undefined)
  const [shownOpening, setShownOpening] = useState(opening)
  if (shownOpening !== opening) {
    setShownOpening(opening)
    setQuery("")
    setScope(opening.scope)
    setStep(null)
    setHighlight(undefined)
    setHighlightedId(undefined)
  }

  const listed = opening.listed
  const searching = query.trim() !== ""
  const projectPath = scope.kind === "sessions" ? scope.projectPath : null
  const projectName =
    projectPath === null
      ? null
      : (lists.find((list) => list.project.path === projectPath)?.project.name ??
        projectPath.split(/[\\/]/).findLast((part) => part !== "") ??
        projectPath)
  const chips = step === null ? paletteChips(scope, projectName) : []

  const allSessions = useMemo(() => lists.flatMap((list) => list.sessions), [lists])
  const archiving = useMemo(() => lists.flatMap((list) => list.archiving), [lists])
  const visible = useMemo(() => visibleSessions(allSessions, archiving), [allSessions, archiving])
  const scoped = useMemo(() => {
    const list = scopeSessions(visible, projectPath)
    return [...list].sort((a, b) => Number(openTabIds.has(b.id)) - Number(openTabIds.has(a.id)))
  }, [visible, projectPath, openTabIds])

  const sessionOptions = useMemo<ReadonlyArray<SessionOption>>(() => {
    if (step !== null || scope.kind === "commands") return NO_SESSION_OPTIONS
    if (scope.kind === "sessions")
      return searching
        ? rankedSessions(scoped, query)
        : scoped.map((session) => ({ session, match: [] }))
    if (searching) {
      const rows = rankedSessions(scoped, query, SESSION_MATCH_LIMIT)
      return rows.map((row, index) => ({
        ...row,
        ...(index === 0 && { caption: { label: "Sessions" } }),
      }))
    }
    const recent = recentSessions(scoped, history, RECENT_SESSION_COUNT)
    return recent.map((session, index) => ({
      session,
      match: [],
      ...(index === 0 && { caption: { label: "Recent sessions" } }),
    }))
  }, [step, scope, searching, scoped, query, history])

  const commandOptions = useMemo(() => {
    if (step !== null || scope.kind === "sessions") return NO_COMMAND_OPTIONS
    const commands = listed.map((l) => l.command)
    if (scope.kind === "commands")
      return paletteRows({ commands, recent, focused: opening.focused, query })
    if (!searching) return paletteRows({ commands, recent, focused: opening.focused, query: "" })
    const rows = paletteRows({ commands, recent, focused: opening.focused, query }).slice(
      0,
      COMMAND_MATCH_LIMIT,
    )
    return rows.map((row, index) => ({
      ...row,
      ...(index === 0 && { caption: { label: "Commands" } }),
    }))
  }, [step, scope, listed, recent, opening.focused, query, searching])

  const choices = useMemo(
    () => (step === null ? NO_CHOICES : choiceRows(step.choices.items, query)),
    [step, query],
  )

  const items = useMemo<ReadonlyArray<CoreQuickPickItem>>(() => {
    if (step !== null)
      return choices.map(({ choice, match }) => ({
        id: choice.id,
        label: choice.label,
        match,
        leading: (
          <span className="iv-command-palette__check">
            {choice.current === true && <Icon name="check" size={14} label="Current" />}
          </span>
        ),
        ...(choice.detail !== undefined && { detail: choice.detail }),
      }))
    return [
      ...sessionOptions.map(({ session, match, caption }) => ({
        id: sessionRowId(session.id),
        label: session.title,
        match,
        muted: !openTabIds.has(session.id),
        leading: (
          <SessionMark
            status={session.status}
            waitingFor={session.waitingFor}
            harness={session.harness}
            projectPath={session.projectPath}
            sessionId={session.id}
            unseen={session.unseen}
            tasks={session.backgroundTasks}
          />
        ),
        trailing: (
          <span className="iv-command-palette__session-meta">
            <Slot slot="session.badge" props={{ session }} />
            <span className="iv-command-palette__age">
              <RelativeTime at={session.lastActivityAt} />
            </span>
          </span>
        ),
        ...(caption !== undefined && { caption }),
      })),
      ...commandOptions.map(({ id, command, match, caption }: PaletteRow) => {
        const key = keys(command.id)
        return {
          id,
          label: command.title,
          match,
          leading: null,
          ...(caption !== undefined && { caption }),
          ...(command.pluginId !== null && {
            badge: <Pill tone="muted">{command.group}</Pill>,
          }),
          trailing: (
            <>
              {searching && <span className="iv-command-palette__group">{command.group}</span>}
              {key !== null && (
                <kbd className="iv-command-palette__key" aria-label={key.aria}>
                  {key.label}
                </kbd>
              )}
              {listed.find((l) => l.command === command)?.choices != null && (
                <Icon name="chevron-right" size={12} />
              )}
            </>
          ),
        }
      }),
    ]
  }, [step, choices, sessionOptions, commandOptions, keys, searching, listed, openTabIds])

  const relevantLists = useMemo(() => {
    if (step !== null || scope.kind === "commands") return NO_LISTS
    if (scope.kind === "sessions" && scope.projectPath !== null)
      return lists.filter((list) => list.project.path === scope.projectPath)
    return lists
  }, [step, scope, lists])
  const failed = relevantLists.filter((list) => hasFailed(list.status))
  const waiting = relevantLists.filter((list) => !list.loaded && !hasFailed(list.status))
  const ready = relevantLists.filter(
    (list) =>
      !hasFailed(list.status) &&
      (list.loaded ||
        list.sessions.length > 0 ||
        (list.status !== undefined && AsyncResult.isSuccess(list.status))),
  )
  const listing = waiting.length > 0 && ready.length === 0

  const notice =
    failed.length === 0 && !(waiting.length > 0 && items.length > 0) ? undefined : (
      <div className="iv-command-palette__notices">
        {failed.map(({ project }) => (
          <ErrorMessage
            key={project.path}
            message={`The sessions of ${project.name} could not be listed.`}
            onRetry={() => {
              registry.refresh(sessionsOf(project.path).status)
              input.current?.focus()
            }}
          />
        ))}
        {waiting.length > 0 && items.length > 0 ? (
          <div className="iv-command-palette__listing" role="status">
            Listing sessions…
          </div>
        ) : null}
      </div>
    )

  const message = (() => {
    if (items.length > 0) return undefined
    if (step !== null)
      return searching ? `No choice matches “${query.trim()}”.` : "Nothing to pick."
    if (listing) return "Listing sessions…"
    if (searching)
      return scope.kind === "sessions"
        ? failed.length > 0 && ready.length === 0
          ? undefined
          : `No session matches “${query.trim()}”.`
        : scope.kind === "commands"
          ? `No command matches “${query.trim()}”.`
          : `No session or command matches “${query.trim()}”.`
    if (scope.kind === "commands") return "No command can run here."
    if (failed.length > 0 && ready.length === 0) return undefined
    if (scope.kind === "sessions")
      return projectPath !== null
        ? "No session in this project yet."
        : "No sessions in the open projects yet."
    return "No command can run here."
  })()

  const remember = (commandId: string) => setRecent(recordRecent(recent, commandId))

  const enter = (command: Command, commandChoices: CommandChoices) => {
    setStep({ command, choices: commandChoices })
    setQuery("")
    setHighlight(commandChoices.items.find((c) => c.current === true)?.id)
  }

  const back = () => {
    if (step === null) return
    setStep(null)
    setQuery("")
    setHighlight(step.command.id)
  }

  const openSession = async (sessionId: string) => {
    const exit = await openTab({ sessionId })
    if (Exit.isFailure(exit))
      notify({
        message: "The session could not be shown.",
        action: { label: "Retry", onClick: () => void openSession(sessionId) },
      })
  }

  const pick = (id: string) => {
    if (step !== null) {
      const { command, choices: current } = step
      remember(command.id)
      return close(() =>
        runCommandChoice(registry, command.id, command.pluginId, () => current.pick(id)),
      )
    }
    if (id.startsWith(SESSION_PREFIX)) {
      close()
      void openSession(id.slice(SESSION_PREFIX.length))
      return
    }
    const row = commandOptions.find((r) => r.id === id)
    if (row === undefined) return
    if (row.command.id === "session.goTo") {
      remember(row.command.id)
      setStep(null)
      setQuery("")
      setScope({ kind: "sessions", projectPath: selectedProject?.path ?? null })
      setHighlight(undefined)
      setHighlightedId(undefined)
      return
    }
    const commandChoices = listed.find((l) => l.command === row.command)?.choices ?? null
    if (commandChoices !== null) return enter(row.command, commandChoices)
    remember(row.command.id)
    close(() => runCommand(registry, row.command.id))
  }

  const activeId =
    highlightedId !== undefined && items.some((item) => item.id === highlightedId)
      ? highlightedId
      : items[0]?.id
  const highlightedCommand =
    step !== null || (activeId !== undefined && commandOptions.some((row) => row.id === activeId))
  const highlightedSession =
    activeId !== undefined &&
    sessionOptions.some((row) => sessionRowId(row.session.id) === activeId)
  const runLabel =
    highlightedCommand || (!highlightedSession && scope.kind === "commands") ? "Run" : "Open"
  const hints =
    step === null
      ? [
          { key: "↑↓", label: "Move" },
          { key: "↵", label: runLabel },
          ...(chips.length > 0
            ? [{ key: formatKey("backspace", { mac: isMac() }), label: "Scope" }]
            : []),
          { key: "Esc", label: "Close" },
        ]
      : CHOICE_HINTS

  const placeholder =
    step !== null
      ? step.choices.placeholder
      : scope.kind === "commands"
        ? "Run a command"
        : scope.kind === "sessions"
          ? "Go to a session"
          : "Search sessions and commands"

  const head =
    step !== null ? (
      <>
        <IconButton
          icon="arrow-left"
          size="sm"
          label="Back to commands"
          tooltip="Back to commands (Esc)"
          onClick={back}
        />
        <span className="iv-command-palette__step">{step.command.title.replace(/…$/, "")}</span>
        <span className="iv-command-palette__rule" aria-hidden="true" />
      </>
    ) : chips.length > 0 ? (
      <span className="iv-command-palette__chips">
        {chips.map((chip) => (
          <span key={chip.id} className="iv-command-palette__chip">
            {chip.label}
          </span>
        ))}
      </span>
    ) : undefined

  return (
    <QuickPick
      open={open}
      onOpenChange={(next) => {
        if (!next) close()
      }}
      label="Search sessions and commands"
      placeholder={placeholder}
      query={query}
      onQueryChange={(next) => {
        if (step === null && query === "" && next.startsWith(">")) {
          setScope({ kind: "commands" })
          setQuery(next.slice(1))
          setHighlight(undefined)
          return
        }
        setQuery(next)
        setHighlight(undefined)
      }}
      items={items}
      onPick={pick}
      {...(message !== undefined && { message })}
      {...(notice !== undefined && { notice })}
      plainDetail
      inputRef={input}
      returnFocus={false}
      hints={hints}
      {...(highlight !== undefined && { highlight })}
      onHighlightChange={setHighlightedId}
      {...(highlightedCommand && { footer: <RunsOn /> })}
      onEscape={() => {
        if (step === null) return false
        back()
        return true
      }}
      onFieldKeyDown={(event) => {
        if (event.key !== "Backspace" || query !== "") return
        if (step !== null) {
          event.preventDefault()
          back()
          return
        }
        if (scope.kind !== "both") {
          event.preventDefault()
          setScope(widenScope(scope))
          setHighlight(undefined)
        }
      }}
      {...(head !== undefined && { head })}
    />
  )
}

function RunsOn() {
  const project = useAtomValue(selectedProjectAtom)
  const sessionId = useAtomValue(selectedSessionIdAtom)
  if (project === null || sessionId === null) return null
  return <RunsOnSession projectPath={project.path} sessionId={sessionId} />
}

function RunsOnSession({ projectPath, sessionId }: { projectPath: string; sessionId: string }) {
  const session = useAtomValue(sessionsOf(projectPath).item(sessionId))
  if (session === undefined) return null
  return (
    <>
      Runs on <span className="iv-command-palette__session">{session.title}</span>
    </>
  )
}
