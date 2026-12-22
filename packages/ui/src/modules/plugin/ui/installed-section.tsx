import { useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react"
import type { PluginStatus } from "@ivin/contracts/plugin"
import { AsyncResult } from "effect/reactivity"
import { useState } from "react"
import { Button, CodeBlock, EmptyMessage, ErrorMessage, Icon, LoadingRows, Switch } from "@ivin/kit"
import { Text } from "../../../core/components/text/text.tsx"
import { desktopPlatform, showInFolder } from "../../file/adapters/show-in-folder.ts"
import { showInFolderLabel } from "../../file/rules/show-in-folder.ts"
import { useOpenFolder } from "../../project/hooks/use-open-folder.ts"
import {
  settingsPageOpenAtom,
  settingsPageSectionsAtom,
  settingsSectionAtom,
} from "../../setting/atoms/settings-page.ts"
import { sectionOfPlugin } from "../../setting/rules/settings-page-sections.ts"
import { pluginLogOf, pluginStatusAtom } from "../atoms/plugin-status.ts"
import { projectPluginsAtom } from "../atoms/project-plugins.ts"
import {
  halvesText,
  healthOf,
  inQuarantine,
  installedPlugins,
  SOURCE_TEXT,
  type PluginHealth,
} from "../rules/installed-plugins.ts"
import { PluginPermissions } from "./plugin-permissions.tsx"
import { useSetPluginEnabled } from "../hooks/use-set-plugin-enabled.ts"
import { PluginProjectsCell } from "./plugin-projects-cell.tsx"
import { WaitingPlugin } from "./plugins-section.tsx"
import "./installed-section.css"

const HEALTH_TEXT: Record<PluginHealth, string> = {
  active: "Active",
  failed: "Failed",
  disabled: "Disabled",
  refused: "Refused",
}

const QUARANTINE_EXPLAINED =
  "It runs alone in its own worker because its files changed or it blocked the shared one. It goes back to the shared worker after 10 minutes without a change."

function QuarantineTag({ status }: { status: PluginStatus }) {
  return inQuarantine(status) ? (
    <span className="iv-installed__tag" title={QUARANTINE_EXPLAINED}>
      In quarantine
    </span>
  ) : null
}

function PluginLog({ id }: { id: string }) {
  const result = useAtomValue(pluginLogOf(id))
  if (AsyncResult.isFailure(result)) return <ErrorMessage message="ivin could not read the log." />
  if (!AsyncResult.isSuccess(result)) return <LoadingRows label="Loading the log" />
  return result.value.length === 0 ? (
    <Text size="sm" tone="faint">
      Its log is empty.
    </Text>
  ) : (
    <CodeBlock text={result.value.join("\n")} />
  )
}

function FolderButtons({ status }: { status: PluginStatus }) {
  const platform = desktopPlatform()
  const { openPath } = useOpenFolder()
  const closeSettings = useAtomSet(settingsPageOpenAtom)
  const folder = status.folder
  if (folder === undefined) return null
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        aria-label={`Open in ivin: ${status.name}`}
        onClick={() => {
          closeSettings(false)
          openPath(folder)
        }}
      >
        Open in ivin
      </Button>
      {platform !== undefined && (
        <Button
          size="sm"
          variant="ghost"
          aria-label={`${showInFolderLabel(platform)}: ${status.name}`}
          onClick={() => void showInFolder(folder)}
        >
          {showInFolderLabel(platform)}
        </Button>
      )}
    </>
  )
}

function DeclaredPermissions({ status }: { status: PluginStatus }) {
  if (status.permissions === undefined) return null
  // `group` is set exactly when the plugin has a server half, whatever its state.
  return (
    <PluginPermissions
      permissions={status.permissions}
      methodDescriptions={status.methodDescriptions}
      hasServer={status.group !== undefined}
    />
  )
}

function NeedsYouCard({ status }: { status: PluginStatus }) {
  const [logOpen, setLogOpen] = useState(false)
  const health = healthOf(status)
  return (
    <li className="iv-installed__card" data-health={health}>
      <div className="iv-installed__line">
        <span className="iv-installed__mark" data-health={health} aria-hidden="true" />
        <Text weight="medium">{status.name}</Text>
        <QuarantineTag status={status} />
        <Text size="sm" tone={health === "failed" ? "danger" : "attention"}>
          {HEALTH_TEXT[health]}
        </Text>
      </div>
      <Text size="sm" tone="muted">
        {SOURCE_TEXT[status.source]} · {halvesText(status)}
      </Text>
      {inQuarantine(status) && (
        <Text size="sm" tone="muted">
          {QUARANTINE_EXPLAINED}
        </Text>
      )}
      {status.refusal !== undefined && (
        <Text size="sm" tone="muted">
          {status.refusal}. Change the id in its package.json to run it.
        </Text>
      )}
      {status.refusal === undefined && (
        <div className="iv-installed__actions">
          <Button
            size="sm"
            variant="ghost"
            aria-label={`${logOpen ? "Hide" : "Show"} the log of ${status.name}`}
            aria-expanded={logOpen}
            onClick={() => setLogOpen(!logOpen)}
          >
            {logOpen ? "Hide log" : "Show log"}
          </Button>
          <FolderButtons status={status} />
        </div>
      )}
      <DeclaredPermissions status={status} />
      {logOpen && <PluginLog id={status.id} />}
    </li>
  )
}

function SettingsLink({ id }: { id: string }) {
  const sections = useAtomValue(settingsPageSectionsAtom)
  const select = useAtomSet(settingsSectionAtom)
  const section = sectionOfPlugin(sections, id)
  if (section === null) {
    return (
      <Text size="sm" tone="faint">
        It has no settings.
      </Text>
    )
  }
  return (
    <Button size="sm" variant="ghost" onClick={() => select(section.key)}>
      {section.group === "app" ? `Settings in ${section.title}` : "Open its settings"}
    </Button>
  )
}

function Row({ status }: { status: PluginStatus }) {
  const [open, setOpen] = useState(false)
  const { set, failed, retry } = useSetPluginEnabled(status.id)
  const off = status.off === true
  return (
    <>
      <tr data-open={open || undefined}>
        <td>
          <button
            type="button"
            className="iv-installed__toggle"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <span className="iv-installed__chevron" aria-hidden="true">
              <Icon name="chevron-right" size={12} />
            </span>
            <span
              className="iv-installed__mark"
              data-health={off ? "off" : "active"}
              aria-hidden="true"
            />
            {status.name}
            <QuarantineTag status={status} />
          </button>
        </td>
        <td>
          <Text tone="muted">{SOURCE_TEXT[status.source]}</Text>
        </td>
        <td>
          <Text tone="muted">{halvesText(status)}</Text>
        </td>
        <td>
          {off ? <Text tone="faint">–</Text> : <PluginProjectsCell status={status} set={set} />}
        </td>
        <td className="iv-installed__switch">
          <Switch
            label={`${status.name} on`}
            checked={!off}
            onChange={(on) => set({ enabled: on })}
          />
        </td>
      </tr>
      {failed && (
        <tr>
          <td colSpan={5}>
            <ErrorMessage
              message={`ivin could not change where ${status.name} runs.`}
              onRetry={retry}
            />
          </td>
        </tr>
      )}
      {open && (
        <tr className="iv-installed__detail">
          <td colSpan={5}>
            <div className="iv-installed__detail-body">
              <div className="iv-installed__actions">
                <SettingsLink id={status.id} />
                <FolderButtons status={status} />
              </div>
              {inQuarantine(status) && (
                <Text as="p" size="sm" tone="muted">
                  {QUARANTINE_EXPLAINED}
                </Text>
              )}
              <DeclaredPermissions status={status} />
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

export function InstalledSection() {
  const result = useAtomValue(pluginStatusAtom)
  const refresh = useAtomRefresh(pluginStatusAtom)
  const projects = useAtomValue(projectPluginsAtom)
  if (AsyncResult.isFailure(result)) {
    return <ErrorMessage message="ivin could not read the plugins." onRetry={refresh} />
  }
  if (!AsyncResult.isSuccess(result)) return <LoadingRows label="Loading plugins" />
  const { needsYou, listed } = installedPlugins(result.value)
  const waiting = AsyncResult.isSuccess(projects)
    ? projects.value.flatMap((state) =>
        state.plugins
          .filter((plugin) => plugin.state !== "trusted")
          .map((plugin) => ({ project: state.project, plugin })),
      )
    : []
  const attentionCount = needsYou.length + waiting.length
  if (attentionCount === 0 && listed.length === 0) {
    return <EmptyMessage>No plugin is installed.</EmptyMessage>
  }
  return (
    <div className="iv-installed">
      {attentionCount > 0 && (
        <section className="iv-installed__group" aria-label="Plugins that need you">
          <Text size="xs" tone="faint" weight="medium">
            Needs you · {attentionCount}
          </Text>
          <ul className="iv-installed__cards">
            {needsYou.map((status, index) => (
              <NeedsYouCard key={`${index}:${status.id}`} status={status} />
            ))}
            {waiting.map(({ project, plugin }) => (
              <WaitingPlugin key={`${project}\0${plugin.id}`} project={project} plugin={plugin} />
            ))}
          </ul>
        </section>
      )}
      {listed.length > 0 && (
        <section className="iv-installed__group" aria-label="Plugins">
          <Text size="xs" tone="faint" weight="medium">
            Plugins · {listed.length}
          </Text>
          <table className="iv-installed__table">
            <thead>
              <tr>
                <th scope="col">Plugin</th>
                <th scope="col">From</th>
                <th scope="col">Runs</th>
                <th scope="col">Projects</th>
                <th scope="col">On</th>
              </tr>
            </thead>
            <tbody>
              {listed.map((status) => (
                <Row key={status.id} status={status} />
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  )
}
