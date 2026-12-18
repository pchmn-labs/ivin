import { useAtomRefresh, useAtomValue } from "@effect/atom-react"
import { AsyncResult } from "effect/reactivity"
import { useState, type ComponentPropsWithRef, type ReactNode } from "react"
import type { Session } from "@ivin/contracts/session"
import type { CommandChoices, HarnessChoice, RunOptionsMenuProps } from "@ivin/plugin-api/ui"
import type { RunOption } from "@ivin/contracts/transcript"
import {
  ColumnMenu,
  ColumnMenuNote,
  type ColumnMenuColumn,
} from "../../../core/components/column-menu/column-menu.tsx"
import { HarnessMark } from "../../../core/components/harness-mark/harness-mark.tsx"
import { Icon } from "../../../core/components/icon/icon.tsx"
import { useCommandHandler } from "../../command/hooks/use-command-handler.ts"
import { runOptionsOf } from "../../server/atoms/list-harnesses.ts"
import { contractSession } from "../rules/plugin-session.ts"
import { HARNESSES } from "../rules/harnesses.ts"
import { OLDER, columnsFor, type RunOptionsLoading } from "../rules/run-option-columns.ts"
import { isRunning } from "../rules/is-running.ts"
import { effortFor, shownRunOptions } from "../rules/run-options.ts"
import "./run-options-menu.css"

const AGENT = "harness"
// Avoid spawning the CLI on every menu open when a harness genuinely has no configured models.
const RETRY_COOLDOWN_MS = 30_000
const lastRetryAt = new Map<Session["harness"], number>()

const claimRetry = (harness: Session["harness"]) => {
  const now = Date.now()
  if (now - (lastRetryAt.get(harness) ?? 0) < RETRY_COOLDOWN_MS) return false
  lastRetryAt.set(harness, now)
  return true
}

const COMMANDS: Record<RunOption, string> = {
  model: "composer.chooseModel",
  effort: "composer.chooseEffort",
  permissionMode: "composer.choosePermissionMode",
}

const PLACEHOLDERS: Record<RunOption, string> = {
  model: "Pick a model",
  effort: "Pick an effort",
  permissionMode: "Pick a permission mode",
}

// The command palette's list of a column's values; null when none can be picked.
const choicesOf = (
  column: ColumnMenuColumn | undefined,
  option: RunOption,
  pick: (option: RunOption, value: string) => void,
): CommandChoices | null => {
  const choices = (column?.sections ?? []).flatMap((section) =>
    section.items
      .filter((item) => item.disabled !== true)
      .map((item) => {
        const detail =
          item.description ?? (section.label === OLDER ? "Older model" : (section.label ?? null))
        return {
          id: item.value,
          label: item.label,
          current: item.checked,
          ...(detail !== null && { detail }),
        }
      }),
  )
  if (choices.length === 0) return null
  return { placeholder: PLACEHOLDERS[option], items: choices, pick: (value) => pick(option, value) }
}

const agentColumn = (
  harnesses: ReadonlyArray<HarnessChoice>,
  session: Session,
): ColumnMenuColumn => ({
  key: AGENT,
  label: "Agent",
  sections: [
    {
      items: harnesses.map(({ harness, installed }) => ({
        value: harness,
        label: HARNESSES[harness].name,
        icon: <HarnessMark mark={HARNESSES[harness].mark} size={14} />,
        description: installed ? null : "Not installed",
        checked: harness === session.harness,
        disabled: session.started || !installed,
        testId: `run-option-harness-${harness}`,
      })),
    },
  ],
  ...(session.started && { note: "Set when the session started." }),
})

// Takes the props the menu's popup gives its trigger.
export function RunOptionsTrigger({
  shown,
  mark,
  loading = false,
  placeholder,
  changed = () => false,
  ...button
}: {
  shown: ReadonlyArray<{ option: RunOption; name: string }>
  mark?: ReactNode
  loading?: boolean
  placeholder?: string
  // Marks the values a failed relaunch changed.
  changed?: (option: RunOption) => boolean
} & ComponentPropsWithRef<"button">) {
  return (
    <button
      type="button"
      className="iv-run-options-menu__trigger"
      aria-busy={loading || undefined}
      {...button}
    >
      {mark}
      {placeholder !== undefined ? (
        <span className="iv-run-options-menu__placeholder">{placeholder}</span>
      ) : (
        shown.map(({ option, name }, index) => (
          <span key={option} className="iv-run-options-menu__part">
            {index > 0 && <span className="iv-run-options-menu__sep">·</span>}
            <span
              className="iv-run-options-menu__value"
              data-changed={changed(option) || undefined}
            >
              {name}
            </span>
          </span>
        ))
      )}
      <Icon name={loading ? "loader" : "chevron-down"} size={12} />
    </button>
  )
}

export function RunOptionsMenu({
  session: pluginSession,
  harnesses = [],
  onHarnessChange,
  switching = false,
  offered,
  previous,
  state,
  onStateChange,
  onChange,
}: RunOptionsMenuProps) {
  const session = contractSession(pluginSession)
  const [query, setQuery] = useState("")
  const offeredResult = useAtomValue(runOptionsOf(session.harness))
  const refreshRunOptions = useAtomRefresh(runOptionsOf(session.harness))
  const refreshingEmpty =
    offered !== null && offered.model.values.length === 0 && offeredResult.waiting
  const loadingOffered =
    (offered === null && (AsyncResult.isInitial(offeredResult) || offeredResult.waiting)) ||
    refreshingEmpty
  const loading = switching || loadingOffered
  const columnLoading: RunOptionsLoading = switching
    ? "switching"
    : loadingOffered
      ? "offered"
      : false
  const optionColumns = columnsFor(offered, session, query, setQuery, null, columnLoading)
  const columns =
    harnesses.length > 1 && onHarnessChange !== undefined
      ? [agentColumn(harnesses, session), ...optionColumns]
      : optionColumns
  const choices = (option: RunOption) => () =>
    choicesOf(
      columnsFor(offered, session, "", setQuery, null, columnLoading).find(
        (column) => column.key === option,
      ),
      option,
      pick,
    )
  const openAt = (option: RunOption) => () => onStateChange({ open: true, start: option })
  useCommandHandler(COMMANDS.model, openAt("model"), true, choices("model"))
  useCommandHandler(COMMANDS.effort, openAt("effort"), true, choices("effort"))
  useCommandHandler(
    COMMANDS.permissionMode,
    openAt("permissionMode"),
    true,
    choices("permissionMode"),
  )

  const pick = (option: RunOption, value: string) => {
    if (value === session[option]) return
    if (option !== "model" || offered === null) return onChange({ [option]: value })
    const effort = effortFor(offered, value, session.effort)
    onChange(effort === session.effort ? { model: value } : { model: value, effort })
  }

  const shown = shownRunOptions(offered, session)
  const running = isRunning(session.status)
  const retryRunOptions = () => {
    if (offeredResult.waiting) return
    const empty =
      AsyncResult.isSuccess(offeredResult) &&
      offeredResult.value !== null &&
      offeredResult.value.model.values.length === 0
    if ((AsyncResult.isFailure(offeredResult) || empty) && claimRetry(session.harness))
      refreshRunOptions()
  }

  return (
    <ColumnMenu
      label="Run options"
      open={state.open}
      onOpenChange={(open) => {
        onStateChange({ ...state, open })
        if (open) retryRunOptions()
        else setQuery("")
      }}
      startColumn={state.start}
      columns={columns}
      onPick={(column, value) => {
        if (column !== AGENT) return pick(column as RunOption, value)
        setQuery("")
        if (value !== session.harness) onHarnessChange?.(value as Session["harness"])
      }}
      hint={running ? "" : "Applies to this session from the next message"}
      trigger={
        <RunOptionsTrigger
          shown={shown}
          mark={<HarnessMark mark={HARNESSES[session.harness].mark} size={14} />}
          loading={loading}
          {...(switching && { placeholder: "Loading…" })}
          changed={(option) => previous !== null && previous[option] !== session[option]}
          data-testid="run-options"
          aria-label={
            switching
              ? `Run options: Loading ${HARNESSES[session.harness].name}`
              : `Run options: ${shown.map(({ name }) => name).join(", ")}`
          }
        />
      }
    >
      {running && <ColumnMenuNote>Applies once the agent finishes this turn.</ColumnMenuNote>}
    </ColumnMenu>
  )
}
