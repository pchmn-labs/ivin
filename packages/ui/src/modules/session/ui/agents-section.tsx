import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { UserHarness, type ProjectDefaults, type RunDefaults } from "@ivin/contracts/harness"
import type { HarnessVersion } from "@ivin/contracts/server"
import type { HarnessRunOptions, RunOptions } from "@ivin/contracts/session"
import type { RunOption } from "@ivin/contracts/transcript"
import { AsyncResult } from "effect/reactivity"
import { Fragment, useState, type ReactNode } from "react"
import { Button, ErrorMessage, Icon, Pill, Select } from "@ivin/kit"
import { ColumnMenu } from "../../../core/components/column-menu/column-menu.tsx"
import { HarnessMark } from "../../../core/components/harness-mark/harness-mark.tsx"
import { Text } from "../../../core/components/text/text.tsx"
import { projectsAtom } from "../../project/atoms/list-projects.ts"
import { projectDefaultsOf, setProjectDefaultsOf } from "../../project/atoms/project-defaults.ts"
import { isInstalled, listHarnessesAtom, runOptionsOf } from "../../server/atoms/list-harnesses.ts"
import { harnessVersionOf } from "../../server/atoms/harness-versions.ts"
import { setSettingOf, shownSettingOf } from "../../setting/atoms/set-setting.ts"
import { HARNESSES } from "../rules/harnesses.ts"
import { columnsFor } from "../rules/run-option-columns.ts"
import { RUN_OPTIONS, shownRunOptions } from "../rules/run-options.ts"
import { AgentUpdate, AgentUpdatesRow } from "./agent-update.tsx"
import { RunOptionsTrigger } from "./run-options-menu.tsx"
import "./agents-section.css"

const ALL_PROJECTS = ""
const HARNESS_PATH = "agents.defaultHarness"

const nameOf = (harness: UserHarness) => HARNESSES[harness].name
const markOf = (harness: UserHarness) => <HarnessMark mark={HARNESSES[harness].mark} size={14} />

const isUserHarness = (value: unknown): value is UserHarness =>
  (UserHarness.literals as ReadonlyArray<unknown>).includes(value)

export const isAgentRowPath = (path: string) =>
  path === HARNESS_PATH || RUN_OPTIONS.some((option) => path.endsWith(`.${option}`))

const isSet = (values: RunDefaults) => RUN_OPTIONS.some((option) => values[option] !== null)

// A value the harness no longer offers falls back to its own default, as the server does.
const resolved = (offered: HarnessRunOptions, values: RunDefaults): RunOptions => {
  const pick = (option: RunOption) => {
    const value = values[option]
    return value !== null && offered[option].values.some((offer) => offer.value === value)
      ? value
      : offered[option].default
  }
  return { model: pick("model"), effort: pick("effort"), permissionMode: pick("permissionMode") }
}

const ownDefaults = (offered: HarnessRunOptions): RunOptions =>
  resolved(offered, {
    model: null,
    effort: null,
    permissionMode: null,
  })

const useRunOptions = (harness: UserHarness) => {
  const result = useAtomValue(runOptionsOf(harness))
  return {
    offered: AsyncResult.getOrElse(result, () => null),
    loading: AsyncResult.isInitial(result) || result.waiting,
  }
}

function useInstalled() {
  const list = AsyncResult.getOrElse(useAtomValue(listHarnessesAtom), () => null)
  return (harness: UserHarness) => {
    const check = list?.harnesses.find(({ id }) => id === harness)
    return check !== undefined && isInstalled(check)
  }
}

function useSettingsRunDefaults(harness: UserHarness) {
  const model = useAtomValue(shownSettingOf(`${harness}.model`))
  const effort = useAtomValue(shownSettingOf(`${harness}.effort`))
  const permissionMode = useAtomValue(shownSettingOf(`${harness}.permissionMode`))
  const saveModel = useAtomSet(setSettingOf(`${harness}.model`))
  const saveEffort = useAtomSet(setSettingOf(`${harness}.effort`))
  const savePermissionMode = useAtomSet(setSettingOf(`${harness}.permissionMode`))
  const text = (value: unknown) => (typeof value === "string" && value !== "" ? value : null)
  const values: RunDefaults = {
    model: text(model.value),
    effort: text(effort.value),
    permissionMode: text(permissionMode.value),
  }
  const saves = { model: saveModel, effort: saveEffort, permissionMode: savePermissionMode }
  const save = (option: RunOption, value: string | null) => saves[option](value)
  const failed = [model, effort, permissionMode].some((shown) => shown.failure !== null)
  return { values, save, failed }
}

function HarnessRow({
  harness,
  installed,
  onChange,
  below,
  path,
  reset,
  disabled,
}: {
  harness: UserHarness
  installed: (harness: UserHarness) => boolean
  onChange: (harness: UserHarness) => void
  below?: ReactNode
  path?: boolean
  reset?: (() => void) | null
  disabled: boolean
}) {
  return (
    <li className="iv-settings-page__setting">
      <div className="iv-settings-page__setting-text">
        <Text weight="medium">New sessions run on</Text>
        <Text size="sm" tone="muted">
          Until you pick another agent before the first message. When this one is not installed, a
          new session takes the first one that is.
        </Text>
        {path === true && (
          <div className="iv-settings-page__path">
            <Text size="xs" tone="faint" mono>
              {HARNESS_PATH}
            </Text>
          </div>
        )}
        {below}
      </div>
      <div className="iv-agents-section__control">
        <Select
          label="New sessions run on"
          value={harness}
          disabled={disabled}
          options={UserHarness.literals.map((choice) => ({
            value: choice,
            label: installed(choice) ? nameOf(choice) : `${nameOf(choice)} (not installed)`,
            icon: markOf(choice),
          }))}
          onChange={(value) => onChange(value as UserHarness)}
        />
        {reset && (
          <Button variant="ghost" size="sm" icon="restore" onClick={reset}>
            Reset
          </Button>
        )}
      </div>
    </li>
  )
}

function AgentRow({
  harness,
  offered,
  loading,
  isDefault,
  version = null,
  values,
  fallback,
  tag,
  description,
  path,
  below,
  resetLabel,
  save,
  reset,
  disabled,
}: {
  harness: UserHarness
  offered: HarnessRunOptions | null
  loading: boolean
  isDefault: boolean
  version?: HarnessVersion | null
  values: RunDefaults
  // What an unset value becomes.
  fallback: RunOptions | null
  // Marks the fallback value in the menu; null marks nothing.
  tag: string | null
  description: string
  path: boolean
  below?: ReactNode
  resetLabel: string
  save: (option: RunOption, value: string | null) => void
  reset: () => void
  disabled: boolean
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const shown =
    offered &&
    fallback &&
    resolved(offered, {
      model: values.model ?? fallback.model,
      effort: values.effort ?? fallback.effort,
      permissionMode: values.permissionMode ?? fallback.permissionMode,
    })
  return (
    <li className="iv-settings-page__setting" data-testid={`agent-defaults-${harness}`}>
      <div className="iv-settings-page__setting-text">
        <span className="iv-agents-section__title">
          <HarnessMark mark={HARNESSES[harness].mark} size={16} />
          <Text weight="medium">{nameOf(harness)}</Text>
          {version !== null && version.installed !== null && (
            <Text size="xs" tone="faint">
              {version.installed}
            </Text>
          )}
          {isDefault && <Pill tone="muted">Default</Pill>}
        </span>
        <Text size="sm" tone="muted">
          {!loading && offered === null ? `${nameOf(harness)} is not installed.` : description}
        </Text>
        {path && (
          <div className="iv-settings-page__path">
            <Text size="xs" tone="faint" mono>
              {RUN_OPTIONS.map((option) => `${harness}.${option}`).join(", ")}
            </Text>
          </div>
        )}
        {below}
      </div>
      {loading && offered === null && (
        <div className="iv-agents-section__control">
          <span className="iv-agents-section__loading" role="status">
            <Icon name="loader" size={12} />
            <span>Loading models…</span>
          </span>
        </div>
      )}
      {offered !== null && fallback !== null && shown !== null && (
        <div className="iv-agents-section__control">
          <ColumnMenu
            label={`${nameOf(harness)} run options`}
            open={open}
            onOpenChange={(next) => {
              setOpen(next)
              if (!next) setQuery("")
            }}
            hint={
              tag === null
                ? "Applies to new sessions"
                : `"(${tag})" marks ${nameOf(harness)}'s own default`
            }
            columns={columnsFor(
              offered,
              shown,
              query,
              setQuery,
              tag === null ? null : { options: fallback, tag },
            )}
            onPick={(column, value) => {
              const option = column as RunOption
              save(option, value === fallback[option] ? null : value)
            }}
            trigger={
              <RunOptionsTrigger
                shown={shownRunOptions(offered, shown)}
                aria-label={`${nameOf(harness)} run options`}
                disabled={disabled}
              />
            }
          />
          {isSet(values) && (
            <Button variant="ghost" size="sm" icon="restore" disabled={disabled} onClick={reset}>
              {resetLabel}
            </Button>
          )}
        </div>
      )}
    </li>
  )
}

function SettingsAgentRow({
  harness,
  isDefault,
  disabled,
}: {
  harness: UserHarness
  isDefault: boolean
  disabled: boolean
}) {
  const { offered, loading } = useRunOptions(harness)
  const { values, save, failed } = useSettingsRunDefaults(harness)
  const version = useAtomValue(harnessVersionOf(harness))
  return (
    <AgentRow
      version={version}
      harness={harness}
      offered={offered}
      loading={loading}
      isDefault={isDefault}
      values={values}
      fallback={offered && ownDefaults(offered)}
      tag="default"
      description={
        isSet(values)
          ? `A new ${nameOf(harness)} session starts with these.`
          : `A new ${nameOf(harness)} session starts with ${nameOf(harness)}'s own defaults.`
      }
      path
      below={
        <>
          {version !== null && <AgentUpdate name={nameOf(harness)} version={version} />}
          {failed && <ErrorMessage message="The change was not saved." />}
        </>
      }
      resetLabel={`Use ${nameOf(harness)}'s defaults`}
      save={save}
      reset={() => RUN_OPTIONS.forEach((option) => save(option, null))}
      disabled={disabled}
    />
  )
}

function SettingsLevel({
  disabled,
  agentSettings,
}: {
  disabled: boolean
  agentSettings: (harness: UserHarness) => ReactNode
}) {
  const installed = useInstalled()
  const shown = useAtomValue(shownSettingOf(HARNESS_PATH))
  const save = useAtomSet(setSettingOf(HARNESS_PATH))
  const harness = isUserHarness(shown.value) ? shown.value : UserHarness.literals[0]
  return (
    <>
      <HarnessRow
        harness={harness}
        installed={installed}
        onChange={save}
        path
        below={shown.failure !== null && <ErrorMessage message={shown.failure} />}
        disabled={disabled}
      />
      <AgentUpdatesRow />
      {UserHarness.literals.map((choice) => (
        <Fragment key={choice}>
          <SettingsAgentRow harness={choice} isDefault={choice === harness} disabled={disabled} />
          {agentSettings(choice)}
        </Fragment>
      ))}
    </>
  )
}

function ProjectAgentRow({
  harness,
  project,
  isDefault,
  values,
  save,
  disabled,
}: {
  harness: UserHarness
  project: string
  isDefault: boolean
  values: RunDefaults
  save: (values: RunDefaults) => void
  disabled: boolean
}) {
  const { offered, loading } = useRunOptions(harness)
  const settings = useSettingsRunDefaults(harness)
  return (
    <AgentRow
      harness={harness}
      offered={offered}
      loading={loading}
      isDefault={isDefault}
      values={values}
      fallback={offered && resolved(offered, settings.values)}
      tag={null}
      description={`What a new ${nameOf(harness)} session in ${project} starts with.`}
      path={false}
      below={isSet(values) && <SetFor project={project} />}
      resetLabel="Reset"
      save={(option, value) => save({ ...values, [option]: value })}
      reset={() => save({ model: null, effort: null, permissionMode: null })}
      disabled={disabled}
    />
  )
}

function SetFor({ project }: { project: string }) {
  return (
    <span className="iv-agents-section__set-for">
      <Text size="xs" tone="accent">
        Set for {project}
      </Text>
    </span>
  )
}

function ProjectLevel({ path, name }: { path: string; name: string }) {
  const installed = useInstalled()
  const settingsHarness = useAtomValue(shownSettingOf(HARNESS_PATH)).value
  const inherited = isUserHarness(settingsHarness) ? settingsHarness : UserHarness.literals[0]
  const defaults = useAtomValue(projectDefaultsOf(path))
  const setDefaults = useAtomSet(setProjectDefaultsOf(path))
  const saving = useAtomValue(setProjectDefaultsOf(path))
  if (defaults === null) return null
  const save = (next: ProjectDefaults) => setDefaults(next)
  const harness = defaults.harness ?? inherited
  return (
    <>
      <HarnessRow
        harness={harness}
        installed={installed}
        onChange={(choice) => save({ ...defaults, harness: choice === inherited ? null : choice })}
        below={defaults.harness !== null && <SetFor project={name} />}
        reset={defaults.harness === null ? null : () => save({ ...defaults, harness: null })}
        disabled={false}
      />
      {UserHarness.literals.map((choice) => (
        <ProjectAgentRow
          key={choice}
          harness={choice}
          project={name}
          isDefault={choice === harness}
          values={defaults.runOptions[choice]}
          save={(values) =>
            save({ ...defaults, runOptions: { ...defaults.runOptions, [choice]: values } })
          }
          disabled={false}
        />
      ))}
      {AsyncResult.isFailure(saving) && (
        <li className="iv-settings-page__setting">
          <ErrorMessage message={`${name}'s defaults were not saved.`} />
        </li>
      )}
    </>
  )
}

// `agentSettings`: an agent's app-wide settings other than its run options, which a project cannot set.
export function AgentsSection({
  disabled,
  agentSettings,
}: {
  disabled: boolean
  agentSettings: (harness: UserHarness) => ReactNode
}) {
  const [scope, setScope] = useState(ALL_PROJECTS)
  const { projects } = useAtomValue(projectsAtom.value)
  const project = projects.find(({ path }) => path === scope)
  return (
    <>
      <li className="iv-settings-page__setting">
        <div className="iv-settings-page__setting-text">
          <Text weight="medium">Applies to</Text>
          <Text size="sm" tone="muted">
            {project === undefined
              ? "What every project takes, unless it sets its own."
              : `${project.name}'s own values, over the ones every project takes. They are stored by ivin, not in the settings file.`}
          </Text>
        </div>
        <Select
          label="Applies to"
          value={project === undefined ? ALL_PROJECTS : project.path}
          options={[
            { value: ALL_PROJECTS, label: "All projects", icon: <Icon name="stack" size={14} /> },
            ...projects.map(({ path, name }) => ({
              value: path,
              label: name,
              icon: <Icon name="folder" size={14} />,
            })),
          ]}
          onChange={setScope}
        />
      </li>
      {project === undefined ? (
        <SettingsLevel disabled={disabled} agentSettings={agentSettings} />
      ) : (
        <ProjectLevel key={project.path} path={project.path} name={project.name} />
      )}
    </>
  )
}
