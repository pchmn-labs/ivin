import { useState, type ReactNode } from "react"
import { Button } from "../core/components/button/button.tsx"
import { Disclosure } from "../core/components/disclosure/disclosure.tsx"
import { Icon, type IconName } from "../core/components/icon/icon.tsx"
import { ListRow } from "../core/components/list-row/list-row.tsx"
import { Text } from "../core/components/text/text.tsx"

type Source = "Built-in" | "User" | "Project"
type State = "active" | "failed" | "disabled" | "waiting"

interface PluginInfo {
  id: string
  name: string
  source: Source
  halves: string
  state: State
  // The section of App its settings show in; "own" gives it an entry under Plugins.
  settings: "views" | "files" | "own" | "none"
  log?: string
}

const PLUGINS: ReadonlyArray<PluginInfo> = [
  { id: "approvals", name: "Approvals", source: "Built-in", halves: "UI + server", state: "active", settings: "none" },
  { id: "changes", name: "Changes", source: "Built-in", halves: "UI + server", state: "active", settings: "views" },
  { id: "composer", name: "Composer", source: "Built-in", halves: "UI + server", state: "active", settings: "none" },
  { id: "file-icons", name: "File icons", source: "Built-in", halves: "UI", state: "active", settings: "files" },
  { id: "files", name: "Files", source: "Built-in", halves: "UI + server", state: "active", settings: "views" },
  { id: "github", name: "GitHub", source: "Built-in", halves: "UI + server", state: "active", settings: "own" },
  { id: "inactive-sessions", name: "Inactive sessions", source: "Built-in", halves: "UI", state: "active", settings: "none" },
  { id: "messages", name: "Messages", source: "Built-in", halves: "UI", state: "active", settings: "none" },
  { id: "prs", name: "Session PRs", source: "Built-in", halves: "UI + server", state: "active", settings: "none" },
  { id: "questions", name: "Questions", source: "Built-in", halves: "UI", state: "active", settings: "none" },
  { id: "sessions", name: "Sessions", source: "Built-in", halves: "UI + server", state: "active", settings: "none" },
  { id: "tool-calls", name: "Tool calls", source: "Built-in", halves: "UI", state: "active", settings: "views" },
  { id: "usage", name: "Usage", source: "Built-in", halves: "UI + server", state: "active", settings: "none" },
  { id: "working", name: "Working", source: "Built-in", halves: "UI", state: "active", settings: "none" },
  { id: "release-notes", name: "Release notes", source: "User", halves: "UI + server", state: "active", settings: "own" },
  {
    id: "my-linter",
    name: "my-linter",
    source: "User",
    halves: "server",
    state: "failed",
    settings: "none",
    log: "error: Cannot find module 'eslint' imported from server.ts:3\nRun `ivin plugin lock my-linter`, then `ivin plugin reload my-linter`.",
  },
  {
    id: "focus-timer",
    name: "focus-timer",
    source: "User",
    halves: "UI + server",
    state: "disabled",
    settings: "none",
    log: "Disabled for blocking: its handler for transcript.onEvent ran past 5 s.",
  },
  { id: "team-snippets", name: "team-snippets", source: "Project", halves: "UI", state: "waiting", settings: "none" },
]

const STATE_TEXT: Record<State, string> = {
  active: "Active",
  failed: "Failed",
  disabled: "Disabled",
  waiting: "Waiting for trust",
}

const sectionTitle = { views: "Views", files: "Files" } as const

const APP_SECTIONS: ReadonlyArray<{ key: string; title: string; icon: IconName; description: string }> = [
  { key: "sessions", title: "Sessions", icon: "app-window", description: "How session tabs open and close, and how long an agent keeps running." },
  { key: "appearance", title: "Appearance", icon: "split", description: "How the window lays out the sidebar and the session area." },
  { key: "files", title: "Files", icon: "folder", description: "The tree of the Files tab." },
  { key: "views", title: "Views", icon: "diff", description: "Where the file view, the diff and the task view open." },
  { key: "storage", title: "Storage", icon: "image", description: "The images you sent to agents. ivin keeps them until you delete them here." },
  { key: "updates", title: "Updates", icon: "download", description: "How ivin gets a new version of itself." },
  { key: "commandLine", title: "Command line", icon: "terminal", description: "Run ivin from your own terminal." },
]

const ownEntries = PLUGINS.filter((p) => p.settings === "own")
const attention = PLUGINS.filter((p) => p.state !== "active")

const dotOf = (state: State) =>
  state === "failed" ? "" : state === "active" ? "proto-dot--ok" : "proto-dot--attention"

function StateMark({ state }: { state: State }) {
  return <span className={`proto-dot ${dotOf(state)}`} aria-hidden="true" />
}

function Page({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return (
    <div className="proto-column">
      <h2 className="proto-title">{title}</h2>
      <Text tone="muted">{description}</Text>
      {children}
    </div>
  )
}

function Stub({ section }: { section: string }) {
  const app = APP_SECTIONS.find((s) => s.key === section)
  if (app !== undefined) {
    const hosted = PLUGINS.filter((p) => p.settings === section)
    return (
      <Page title={app.title} description={app.description}>
        <div className="proto-stub">
          <Text tone="faint" size="sm">
            The settings of this section are as they are today.
          </Text>
          {hosted.length > 0 && (
            <ul className="proto-list">
              {hosted.map((p) => (
                <li key={p.id} className="proto-row">
                  <div className="proto-row__text">
                    <span className="proto-row__name">{p.name} placement</span>
                    <Text tone="muted" size="sm">
                      Where the {p.name} plugin's view opens.
                    </Text>
                    <Text tone="faint" size="xs" mono>
                      {p.id}.placement
                    </Text>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Page>
    )
  }
  const own = ownEntries.find((p) => `plugin:${p.id}` === section)
  if (own !== undefined) {
    return <Page title={own.name} description={`Settings of the ${own.name} plugin.`} />
  }
  return <Page title="Trust" description="The plugins your trusted projects ship, and which of their changes run." />
}

function InstalledNote({ plugin, go }: { plugin: PluginInfo; go: (section: string) => void }) {
  if (plugin.settings === "views" || plugin.settings === "files") {
    const key = plugin.settings
    return (
      <button type="button" className="proto-link" onClick={() => go(key)}>
        Settings in {sectionTitle[key]} →
      </button>
    )
  }
  if (plugin.settings === "own") {
    return (
      <button type="button" className="proto-link" onClick={() => go(`plugin:${plugin.id}`)}>
        Open its settings →
      </button>
    )
  }
  return null
}

function Log({ plugin }: { plugin: PluginInfo }) {
  if (plugin.log === undefined) return null
  return <pre className="proto-log">{plugin.log}</pre>
}

interface Shell {
  nav: (selected: string, select: (key: string) => void) => ReactNode
  installed: (go: (section: string) => void) => ReactNode
}

function Window({ shell }: { shell: Shell }) {
  const [selected, setSelected] = useState("installed")
  return (
    <div className="proto-stage">
      <div className="proto-window">
        <aside className="proto-card proto-card--nav">
          <div className="proto-nav-top" />
          <div className="proto-nav-head">
            <Icon name="arrow-left" size={14} />
            Settings
          </div>
          <ul className="proto-nav-list">{shell.nav(selected, setSelected)}</ul>
          <div className="proto-nav-foot">
            <ListRow leading={<Icon name="brackets-curly" size={14} />} title="Open settings.json" />
          </div>
        </aside>
        <main className="proto-card proto-card--main">
          {selected === "installed" ? shell.installed(setSelected) : <Stub section={selected} />}
        </main>
      </div>
    </div>
  )
}

const navRow = (key: string, title: string, icon: IconName, selected: string, select: (key: string) => void, meta?: ReactNode) => (
  <li key={key}>
    <ListRow
      leading={<Icon name={icon} size={14} />}
      title={title}
      selected={key === selected}
      onSelect={() => select(key)}
      {...(meta !== undefined && { meta })}
    />
  </li>
)

const pluginNavRows = (selected: string, select: (key: string) => void, attentionOnInstalled: boolean) => [
  navRow(
    "installed",
    "Installed",
    "stack",
    selected,
    select,
    attentionOnInstalled ? <span className="proto-dot" aria-label="A plugin failed" /> : undefined,
  ),
  navRow("trust", "Trust", "lock", selected, select),
  ...ownEntries.map((p) => navRow(`plugin:${p.id}`, p.name, "stack", selected, select)),
]

function Table({ plugins, go }: { plugins: ReadonlyArray<PluginInfo>; go: (section: string) => void }) {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <table className="proto-table">
      <thead>
        <tr>
          <th>Plugin</th>
          <th>From</th>
          <th>Runs</th>
          <th>State</th>
        </tr>
      </thead>
      <tbody>
        {plugins.flatMap((p) => {
          const expanded = open === p.id
          const rows = [
            <tr key={p.id} {...(expanded && { "data-open": "" })}>
              <td>
                <button type="button" className="proto-name" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : p.id)}>
                  <StateMark state={p.state} />
                  {p.name}
                </button>
              </td>
              <td>
                <Text tone="muted">{p.source}</Text>
              </td>
              <td>
                <Text tone="muted">{p.halves}</Text>
              </td>
              <td>
                <Text tone="muted">{STATE_TEXT[p.state]}</Text>
              </td>
            </tr>,
          ]
          if (expanded) {
            rows.push(
              <tr key={`${p.id}-detail`} className="proto-detail">
                <td colSpan={4}>
                  {p.settings === "none" ? (
                    <Text tone="faint" size="sm">
                      It has no settings.
                    </Text>
                  ) : (
                    <InstalledNote plugin={p} go={go} />
                  )}
                </td>
              </tr>,
            )
          }
          return rows
        })}
      </tbody>
    </table>
  )
}

function NeedsYou({ go }: { go: (section: string) => void }) {
  const [openLog, setOpenLog] = useState<string | null>("my-linter")
  void go
  return (
    <>
      <p className="proto-group-title">Needs you · {attention.length}</p>
      {attention.map((p) => (
        <div key={p.id} className={`proto-attention-card ${p.state === "failed" ? "proto-attention-card--failed" : ""}`}>
          <div className="proto-row__name">
            <StateMark state={p.state} />
            {p.name}
            <Text tone={p.state === "failed" ? "danger" : "attention"} size="sm">
              {STATE_TEXT[p.state]}
            </Text>
          </div>
          <Text tone="muted" size="sm">
            {p.source} · {p.halves}
          </Text>
          {p.state === "waiting" && (
            <div className="proto-row__end">
              <Button variant="ghost" size="sm">
                Review
              </Button>
              <Button variant="primary" size="sm">
                Trust this version
              </Button>
            </div>
          )}
          {p.log !== undefined && (
            <>
              <div>
                <Button variant="ghost" size="sm" onClick={() => setOpenLog(openLog === p.id ? null : p.id)}>
                  {openLog === p.id ? "Hide logs" : "Show logs"}
                </Button>
              </div>
              {openLog === p.id && <Log plugin={p} />}
            </>
          )}
        </div>
      ))}
    </>
  )
}

const labelsNav = (selected: string, select: (key: string) => void) => (
  <>
    <li className="proto-group-label">App</li>
    {APP_SECTIONS.map((s) => navRow(s.key, s.title, s.icon, selected, select))}
    <li className="proto-group-label">Plugins</li>
    {pluginNavRows(selected, select, true)}
  </>
)

const healthy = PLUGINS.filter((p) => p.state === "active")

/* A. One table: the plugins that need you on top as cards, everything else in a single table. */
function OneTable() {
  return (
    <Window
      shell={{
        nav: labelsNav,
        installed: (go) => (
          <Page title="Installed" description={`${PLUGINS.length} plugins: the ones ivin ships, yours and your projects'.`}>
            <NeedsYou go={go} />
            <p className="proto-group-title">Running · {healthy.length}</p>
            <Table plugins={healthy} go={go} />
          </Page>
        ),
      }}
    />
  )
}

/* B. Tables by origin: the same cards on top, then one table per origin that folds, Built-in folded. */
function ByOrigin() {
  const groups: ReadonlyArray<{ source: Source; title: string; open: boolean }> = [
    { source: "User", title: "Yours", open: true },
    { source: "Project", title: "From your projects", open: true },
    { source: "Built-in", title: "Built-in", open: false },
  ]
  return (
    <Window
      shell={{
        nav: labelsNav,
        installed: (go) => (
          <Page title="Installed" description={`${PLUGINS.length} plugins: the ones ivin ships, yours and your projects'.`}>
            <NeedsYou go={go} />
            {groups.map((g) => {
              const list = healthy.filter((p) => p.source === g.source)
              return list.length === 0 ? null : (
                <div key={g.source} style={{ marginTop: "var(--iv-space-5)" }}>
                  <Disclosure defaultOpen={g.open} summary={`${g.title} · ${list.length}`}>
                    <Table plugins={list} go={go} />
                  </Disclosure>
                </div>
              )
            })}
          </Page>
        ),
      }}
    />
  )
}

export const VARIANTS: ReadonlyArray<{ name: string; render: () => ReactNode }> = [
  { name: "One table", render: OneTable },
  { name: "By origin", render: ByOrigin },
]
