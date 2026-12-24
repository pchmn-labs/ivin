import { useAtomSet, useAtomValue } from "@effect/atom-react"
import type { PluginSettingValue } from "@ivin/contracts/setting"
import { useId, useState } from "react"
import { ErrorMessage, Select, Switch, TextField } from "@ivin/kit"
import { Text } from "../../../core/components/text/text.tsx"
import { contributionsAtom } from "../../plugin/atoms/contributions.ts"
import { SettingRow as SettingRowLayout } from "./setting-row.tsx"
import { SlotContribution } from "../../../app/slot-renderer.tsx"
import { setSettingOf, shownSettingOf } from "../atoms/set-setting.ts"
import { settingsPageSectionsAtom, settingsSectionAtom } from "../atoms/settings-page.ts"
import { countOf } from "../rules/count-of.ts"
import { settingsLoadedAtom, settingsProblemAtom } from "../atoms/settings.ts"
import { ignoredPluginSettingMessage } from "../rules/setting-message.ts"
import type { PageSetting } from "../rules/settings-page-sections.ts"
import { KeybindingsSection } from "../../keybinding/ui/keybindings-section.tsx"
import { InstalledSection } from "../../plugin/ui/installed-section.tsx"
import { PluginsSection } from "../../plugin/ui/plugins-section.tsx"
import { CommandLineSection } from "./command-line-section.tsx"
import { ListSetting } from "./list-setting.tsx"
import { ImagesSection } from "./images-section.tsx"
import { VariablesSetting } from "./variables-setting.tsx"
import { SettingsFileProblem } from "./settings-file-problem.tsx"
import { themeChoicesAtom } from "../../theme/atoms/themes.ts"
import { ProjectDiagramTheme } from "../../theme/ui/project-diagram-theme.tsx"
import { ThemeProblems } from "../../theme/ui/theme-problems.tsx"
import { UpdatesPanel } from "../../update/ui/updates-panel.tsx"
import { AgentsSection, isAgentRowPath } from "../../session/ui/agents-section.tsx"
import "./settings-page.css"

function DraftField<Value extends number | string>({
  label,
  value,
  parse,
  invalidMessage,
  suffix,
  numeric,
  disabled,
  describedBy,
  save,
}: {
  label: string
  value: Value
  // Null when the typed text is not acceptable.
  parse: (draft: string) => Value | null
  invalidMessage: string
  suffix?: string
  numeric?: boolean
  disabled: boolean
  describedBy: string
  save: (value: Value) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const typed = draft ?? String(value)
  const invalid = draft !== null && parse(draft) === null
  const invalidId = useId()
  const commit = () => {
    if (draft === null) return
    const next = parse(draft)
    if (next === null) return
    setDraft(null)
    if (next !== value) save(next)
  }
  return (
    <div className="iv-settings-page__count">
      <div className="iv-settings-page__count-field">
        <TextField
          label={label}
          value={typed}
          {...(numeric === true && { inputMode: "numeric" as const })}
          disabled={disabled}
          aria-invalid={invalid}
          aria-describedby={invalid ? `${describedBy} ${invalidId}` : describedBy}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit()
            if (event.key === "Escape" && draft !== null) {
              event.stopPropagation()
              setDraft(null)
            }
          }}
        />
        {suffix !== undefined && <Text tone="muted">{suffix}</Text>}
      </div>
      {invalid && (
        <div id={invalidId}>
          <ErrorMessage message={invalidMessage} />
        </div>
      )}
    </div>
  )
}

const numberOf = (draft: string): number | null => {
  const trimmed = draft.trim()
  return trimmed !== "" && Number.isFinite(Number(trimmed)) ? Number(trimmed) : null
}

function SettingRow({
  setting,
  disabled,
  nested,
}: {
  setting: PageSetting
  disabled: boolean
  nested?: boolean
}) {
  const shown = useAtomValue(shownSettingOf(setting.path))
  const save = useAtomSet(setSettingOf(setting.path))
  const writing = useAtomValue(setSettingOf(setting.path)).waiting
  const themes = useAtomValue(themeChoicesAtom)
  const descriptionId = useId()
  const type = setting.plugin?.type
  const control =
    type === "list"
      ? "list"
      : setting.count !== undefined
        ? "count"
        : setting.choices !== undefined || setting.themeFor !== undefined
          ? "choice"
          : type === "number"
            ? "number"
            : type === "string"
              ? "text"
              : "switch"
  return (
    <SettingRowLayout
      nested={nested}
      title={setting.label}
      description={setting.description}
      descriptionId={descriptionId}
      below={
        <>
          <div className="iv-settings-page__path">
            <Text size="xs" tone="faint" mono>
              {setting.path}
            </Text>
          </div>
          {setting.plugin?.ignored === true && (
            <Text size="sm" tone="muted">
              {ignoredPluginSettingMessage(setting.plugin)}
            </Text>
          )}
          {control === "list" && setting.plugin !== undefined && (
            <ListSetting
              setting={setting.plugin}
              disabled={disabled}
              writing={writing}
              save={save}
            />
          )}
          {shown.failure !== null && (
            <ErrorMessage
              message={shown.failure}
              onRetry={() =>
                save(
                  control === "list"
                    ? (shown.value as PluginSettingValue)
                    : control === "count" || control === "number"
                      ? Number(shown.value)
                      : control === "switch"
                        ? shown.value === true
                        : String(shown.value),
                )
              }
            />
          )}
        </>
      }
      control={
        control === "list" ? null : control === "count" && setting.count !== undefined ? (
          <DraftField
            label={setting.label}
            value={Number(shown.value)}
            parse={(draft) => countOf(draft, setting.count!.min)}
            invalidMessage={`Enter a whole number of ${setting.count.unit}, ${setting.count.min} or more.`}
            suffix={setting.count.unit}
            numeric
            disabled={disabled}
            describedBy={descriptionId}
            save={save}
          />
        ) : control === "number" ? (
          <DraftField
            label={setting.label}
            value={Number(shown.value)}
            parse={numberOf}
            invalidMessage="Enter a number."
            disabled={disabled}
            describedBy={descriptionId}
            save={save}
          />
        ) : control === "text" ? (
          <DraftField
            label={setting.label}
            value={String(shown.value)}
            parse={(draft) => draft}
            invalidMessage=""
            disabled={disabled}
            describedBy={descriptionId}
            save={save}
          />
        ) : control === "switch" ? (
          <Switch
            label={setting.label}
            checked={shown.value === true}
            disabled={disabled}
            onChange={save}
            aria-describedby={descriptionId}
          />
        ) : (
          <Select
            label={setting.label}
            value={String(shown.value)}
            options={
              setting.themeFor === undefined ? (setting.choices ?? []) : themes[setting.themeFor]
            }
            disabled={disabled}
            onChange={save}
            aria-describedby={descriptionId}
          />
        )
      }
    />
  )
}

export function SettingsPage() {
  const selected = useAtomValue(settingsSectionAtom)
  const problem = useAtomValue(settingsProblemAtom)
  // Before the file is read the switches show defaults, and a pick made then is dropped when it loads.
  const loaded = useAtomValue(settingsLoadedAtom)
  const sections = useAtomValue(settingsPageSectionsAtom)
  const contributions = useAtomValue(contributionsAtom)
  const section = sections.find((s) => s.key === selected) ?? sections[0]!
  const sectionContributions = contributions.filter(
    (c) =>
      c.slot === "settings.section" &&
      (section.pluginId !== undefined
        ? c.pluginId === section.pluginId
        : section.pluginIds.includes(c.pluginId)),
  )
  const ownsPage = section.pluginId !== undefined && sectionContributions.length > 0
  const settingRows =
    section.key === "harnesses"
      ? null
      : section.settings.map((setting) => (
          <SettingRow key={setting.path} setting={setting} disabled={problem !== null || !loaded} />
        ))
  // The Agents section draws its run options as one row per agent, and an agent's other settings under its row.
  const agentSettings = (harness: string) =>
    section.settings
      .filter((setting) => setting.path.startsWith(`${harness}.`) && !isAgentRowPath(setting.path))
      .map((setting) => {
        const Row = setting.path === `${harness}.env` ? VariablesSetting : SettingRow
        return (
          <Row key={setting.path} setting={setting} disabled={problem !== null || !loaded} nested />
        )
      })
  const rows = (
    <ul className="iv-settings-page__list">
      {section.key === "commandLine" ? (
        <CommandLineSection />
      ) : section.key === "storage" ? (
        <ImagesSection />
      ) : section.key === "trust" ? (
        <PluginsSection />
      ) : section.key === "harnesses" ? (
        <AgentsSection disabled={problem !== null || !loaded} agentSettings={agentSettings} />
      ) : null}
      {settingRows}
      {section.key === "appearance" && <ProjectDiagramTheme />}
    </ul>
  )
  return (
    <div className="iv-settings-page">
      <section className="iv-settings-page__column" aria-labelledby="iv-settings-page-title">
        {problem !== null && <SettingsFileProblem problem={problem} />}
        {section.key === "appearance" && <ThemeProblems />}
        <h2 className="iv-settings-page__title" id="iv-settings-page-title">
          {section.title}
        </h2>
        <Text tone="muted">{section.description}</Text>
        {section.key === "updates" && <UpdatesPanel />}
        {section.key === "installed" ? (
          <InstalledSection />
        ) : section.key === "keybindings" ? (
          <KeybindingsSection />
        ) : ownsPage ? (
          sectionContributions.map((contribution) => (
            <SlotContribution key={contribution.id} contribution={contribution} props={{}} />
          ))
        ) : (
          <>
            {rows}
            {sectionContributions.map((contribution) => (
              <SlotContribution key={contribution.id} contribution={contribution} props={{}} />
            ))}
          </>
        )}
      </section>
    </div>
  )
}
