import { RegistryContext, useAtom, useAtomValue } from "@effect/atom-react"
import type { CommandChoices } from "@ivin/plugin-api/ui"
import { useContext, useMemo, useState } from "react"
import { IconButton } from "../../../core/components/button/button.tsx"
import { Icon } from "../../../core/components/icon/icon.tsx"
import { Pill } from "../../../core/components/pill/pill.tsx"
import {
  QuickPick,
  type CoreQuickPickItem,
} from "../../../core/components/quick-pick/quick-pick.tsx"
import { focusAreas } from "../../keybinding/adapters/focus-areas.ts"
import { useCommandKeys } from "../../keybinding/hooks/use-key-hint.ts"
import { selectedProjectAtom } from "../../project/atoms/selected-project.ts"
import { sessionsOf } from "../../session/atoms/list-sessions.ts"
import { selectedSessionIdAtom } from "../../tab/atoms/selected-session-id.ts"
import { commandHandlersAtom, commandsAtom, recentCommandsAtom } from "../atoms/commands.ts"
import { runCommand, runCommandChoice } from "../atoms/run-command.ts"
import { handles } from "../rules/command.ts"
import { reportPluginFailureAtom } from "../../plugin/atoms/report-plugin-failure.ts"
import { useCommandHandler } from "../hooks/use-command-handler.ts"
import type { Command } from "../rules/command.ts"
import { choiceRows, focusGroup, paletteRows, recordRecent } from "../rules/palette.ts"
import "./command-palette.css"

interface Listed {
  readonly command: Command
  readonly choices: CommandChoices | null
}

interface Opening {
  readonly listed: ReadonlyArray<Listed>
  readonly focused: string | null
  readonly returnTo: HTMLElement | null
}

const COMMAND_HINTS = [
  { key: "↑↓", label: "Move" },
  { key: "↵", label: "Run" },
  { key: "Esc", label: "Close" },
]

const CHOICE_HINTS = [
  { key: "↑↓", label: "Move" },
  { key: "↵", label: "Pick" },
  { key: "Esc", label: "Back" },
]

export function CommandPalette() {
  const registry = useContext(RegistryContext)
  const [opening, setOpening] = useState<Opening | null>(null)
  const [open, setOpen] = useState(false)

  useCommandHandler("palette.open", () => {
    if (open) return
    const handlers = registry.get(commandHandlersAtom)
    const listed = registry.get(commandsAtom).flatMap((command): Array<Listed> => {
      if (command.hideInPalette === true) return []
      const handler = handlers.findLast(handles(command.id))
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
    })
    setOpen(true)
  })

  const close = (then?: () => void) => {
    setOpen(false)
    if (opening?.returnTo?.isConnected === true) opening.returnTo.focus()
    then?.()
  }

  if (opening === null) return null
  return <Palette open={open} opening={opening} close={close} />
}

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
  const [query, setQuery] = useState("")
  const [step, setStep] = useState<{ command: Command; choices: CommandChoices } | null>(null)
  const [highlight, setHighlight] = useState<string | undefined>(undefined)
  const [shownOpening, setShownOpening] = useState(opening)
  if (shownOpening !== opening) {
    setShownOpening(opening)
    setQuery("")
    setStep(null)
    setHighlight(undefined)
  }

  const listed = opening.listed
  const searching = query.trim() !== ""
  const rows = useMemo(
    () =>
      paletteRows({
        commands: listed.map((l) => l.command),
        recent,
        focused: opening.focused,
        query,
      }),
    [listed, recent, opening.focused, query],
  )
  const choices = useMemo(
    () => (step === null ? [] : choiceRows(step.choices.items, query)),
    [step, query],
  )

  const items: ReadonlyArray<CoreQuickPickItem> =
    step === null
      ? rows.map(({ id, command, match, caption }) => {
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
        })
      : choices.map(({ choice, match }) => ({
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

  const pick = (id: string) => {
    if (step !== null) {
      const { command, choices: current } = step
      remember(command.id)
      return close(() =>
        runCommandChoice(registry, command.id, command.pluginId, () => current.pick(id)),
      )
    }
    const row = rows.find((r) => r.id === id)
    if (row === undefined) return
    const commandChoices = listed.find((l) => l.command === row.command)?.choices ?? null
    if (commandChoices !== null) return enter(row.command, commandChoices)
    remember(row.command.id)
    close(() => runCommand(registry, row.command.id))
  }

  const nothing = searching
    ? `No ${step === null ? "command" : "choice"} matches “${query.trim()}”.`
    : step === null
      ? "No command can run here."
      : "Nothing to pick."

  return (
    <QuickPick
      open={open}
      onOpenChange={(next) => {
        if (!next) close()
      }}
      label="Command palette"
      placeholder={step === null ? "Run a command" : step.choices.placeholder}
      query={query}
      onQueryChange={(next) => {
        setQuery(next)
        setHighlight(undefined)
      }}
      items={items}
      onPick={pick}
      {...(items.length === 0 && { message: nothing })}
      plainDetail
      returnFocus={false}
      hints={step === null ? COMMAND_HINTS : CHOICE_HINTS}
      {...(highlight !== undefined && { highlight })}
      footer={<RunsOn />}
      onEscape={() => {
        if (step === null) return false
        back()
        return true
      }}
      onFieldKeyDown={(event) => {
        if (event.key === "Backspace" && query === "" && step !== null) {
          event.preventDefault()
          back()
        }
      }}
      {...(step !== null && {
        head: (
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
        ),
      })}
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
