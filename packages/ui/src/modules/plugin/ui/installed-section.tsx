import { useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react"
import type { PluginStatus } from "@ivin/contracts/plugin"
import { AsyncResult } from "effect/reactivity"
import { useEffect, useId, useRef, useState } from "react"
import { Button, CodeBlock, ErrorMessage, LoadingRows, Switch } from "@ivin/kit"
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
import { AddLineButton, FoldChevron, FoldedSetting } from "../../setting/ui/folded-setting.tsx"
import { SettingList } from "../../setting/ui/setting-row.tsx"
import { externalPluginsAtom } from "../atoms/external-plugins.ts"
import { installDraftAtom } from "../atoms/install-plugin.ts"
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
import { EMPTY_DRAFT } from "../rules/install-source.ts"
import { externalSourceText } from "../rules/external-source.ts"
import {
  ExternalPluginActions,
  UninstallExternalPlugin,
  WaitingExternalPlugin,
} from "./external-plugin-parts.tsx"
import { InstallPluginLine } from "./install-plugin-line.tsx"
import { PluginAgentInstructions } from "./plugin-agent-instructions.tsx"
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
    <>
      <PluginPermissions
        permissions={status.permissions}
        methodDescriptions={status.methodDescriptions}
        hasServer={status.group !== undefined}
      />
      <PluginAgentInstructions text={status.agentInstructions} />
    </>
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
          {status.refusal}.{" "}
          {status.source === "external"
            ? "Uninstall it, or change the id of the other plugin."
            : "Change the id in its package.json to run it."}
        </Text>
      )}
      {status.refusal !== undefined && status.source === "external" && (
        <UninstallExternalPlugin id={status.id} name={status.name} />
      )}
      {status.refusal === undefined && (
        <ExternalPluginActions status={status}>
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
        </ExternalPluginActions>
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

function PluginDetail({ status }: { status: PluginStatus }) {
  return (
    <div className="iv-installed__detail">
      {status.installedFrom !== undefined && (
        <Text as="p" size="sm" tone="muted">
          Installed from {externalSourceText(status.installedFrom)}
        </Text>
      )}
      {inQuarantine(status) && (
        <Text as="p" size="sm" tone="muted">
          {QUARANTINE_EXPLAINED}
        </Text>
      )}
      <DeclaredPermissions status={status} />
      <ExternalPluginActions status={status}>
        <SettingsLink id={status.id} />
        <FolderButtons status={status} />
      </ExternalPluginActions>
    </div>
  )
}

function PluginLine({ status }: { status: PluginStatus }) {
  const [open, setOpen] = useState(false)
  const { set, failed, retry } = useSetPluginEnabled(status.id)
  const off = status.off === true
  return (
    <li className="iv-installed__plugin">
      <div className="iv-installed__row">
        <span
          className="iv-installed__mark"
          data-health={off ? "off" : "active"}
          aria-hidden="true"
        />
        <button
          type="button"
          className="iv-installed__toggle"
          data-off={off || undefined}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {status.name}
          <QuarantineTag status={status} />
        </button>
        <span className="iv-installed__runs">{halvesText(status)}</span>
        <span className="iv-installed__projects">
          {!off && <PluginProjectsCell status={status} set={set} />}
        </span>
        <span className="iv-installed__switch">
          <Switch
            label={`${status.name} on`}
            checked={!off}
            onChange={(on) => set({ enabled: on })}
          />
        </span>
        <FoldChevron open={open} />
      </div>
      {failed && (
        <div className="iv-installed__failure">
          <ErrorMessage
            message={`ivin could not change where ${status.name} runs.`}
            onRetry={retry}
          />
        </div>
      )}
      {open && <PluginDetail status={status} />}
    </li>
  )
}

function PluginGroup({
  title,
  description,
  plugins,
  own = false,
}: {
  title: string
  description: string
  plugins: ReadonlyArray<PluginStatus>
  // The user's own, where a plugin is added.
  own?: boolean
}) {
  const [open, setOpen] = useState(own)
  const adding = useAtomValue(installDraftAtom) !== null && own
  const setDraft = useAtomSet(installDraftAtom)
  const body = useRef<HTMLDivElement>(null)
  const [cancelled, setCancelled] = useState(false)
  const bodyId = useId()
  useEffect(() => {
    if (!cancelled) return
    setCancelled(false)
    body.current?.querySelector<HTMLElement>(".iv-folded-setting__add button")?.focus()
  }, [cancelled])
  const count = plugins.length
  return (
    <FoldedSetting
      title={title}
      count={count === 0 ? "No plugins" : `${count} plugin${count === 1 ? "" : "s"}`}
      open={open}
      onOpenChange={setOpen}
      bodyId={bodyId}
      head={
        <Text size="sm" tone="muted">
          {description}
        </Text>
      }
    >
      <div ref={body}>
        {(count > 0 || adding) && (
          <div className="iv-folded-setting__box">
            {count > 0 && (
              <ul className="iv-installed__plugins" aria-label={title}>
                {plugins.map((status) => (
                  <PluginLine key={status.id} status={status} />
                ))}
              </ul>
            )}
            {adding && <InstallPluginLine onCancel={() => setCancelled(true)} />}
          </div>
        )}
        {own && !adding && (
          <AddLineButton onClick={() => setDraft(EMPTY_DRAFT)}>Add a plugin from git</AddLineButton>
        )}
      </div>
    </FoldedSetting>
  )
}

export function InstalledSection() {
  const result = useAtomValue(pluginStatusAtom)
  const refresh = useAtomRefresh(pluginStatusAtom)
  const projects = useAtomValue(projectPluginsAtom)
  const externals = useAtomValue(externalPluginsAtom)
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
  const untrusted = AsyncResult.isSuccess(externals)
    ? externals.value.filter((plugin) => plugin.state !== "trusted")
    : []
  const attentionCount = needsYou.length + waiting.length + untrusted.length
  const from = (...sources: ReadonlyArray<PluginStatus["source"]>) =>
    listed.filter(({ source }) => sources.includes(source))
  const ofProjects = from("project")
  const builtin = from("builtin")
  return (
    <>
      {attentionCount > 0 && (
        <section className="iv-installed__needs-you" aria-label="Plugins that need you">
          <Text size="xs" tone="faint" weight="medium">
            Needs you · {attentionCount}
          </Text>
          <ul className="iv-installed__cards">
            {untrusted.map((plugin) => (
              <WaitingExternalPlugin key={`external\0${plugin.id}`} plugin={plugin} />
            ))}
            {needsYou.map((status, index) => (
              <NeedsYouCard key={`${index}:${status.id}`} status={status} />
            ))}
            {waiting.map(({ project, plugin }) => (
              <WaitingPlugin key={`${project}\0${plugin.id}`} project={project} plugin={plugin} />
            ))}
          </ul>
        </section>
      )}
      <SettingList>
        <PluginGroup
          title="Your plugins"
          description="From your ~/.ivin/plugins folder, or installed from git."
          plugins={from("user", "external")}
          own
        />
        {ofProjects.length > 0 && (
          <PluginGroup
            title="Plugins of your projects"
            description="From the .ivin/plugins folder of each project."
            plugins={ofProjects}
          />
        )}
        {builtin.length > 0 && (
          <PluginGroup title="Built-in" description="Shipped with ivin." plugins={builtin} />
        )}
      </SettingList>
    </>
  )
}
