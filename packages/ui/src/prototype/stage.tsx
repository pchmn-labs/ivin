import { type ComponentType, useState } from "react"
import { IconButton } from "../core/components/button/button.tsx"
import { Icon } from "../core/components/icon/icon.tsx"
import { Menu } from "../core/components/menu/menu.tsx"
import { QuickPick } from "../core/components/quick-pick/quick-pick.tsx"
import { Tab, TabList } from "../core/components/tab/tab.tsx"
import "../core/components/block/block.css"
import { type MiniApp, type Model, SESSIONS, stateLine, useMiniApps } from "./model.ts"
import { AppIcon, StateDot } from "./parts.tsx"

export interface Ctx {
  readonly model: Model
  readonly openApp: (id: string) => void
  readonly closeApp: (id: string) => void
}

export interface Variant {
  readonly name: string
  readonly ListPage: ComponentType<Ctx>
  readonly AppPage: ComponentType<Ctx & { readonly app: MiniApp }>
  // Asked before a tab opens, in place of inside the tab.
  readonly TrustDialog?: ComponentType<Ctx & { readonly app: MiniApp; readonly onDone: () => void }>
}

type TabId = "session" | "list" | `app:${string}`

export function Stage({ variant }: { variant: Variant }) {
  const model = useMiniApps()
  const [tabs, setTabs] = useState<ReadonlyArray<TabId>>(["session", "list", "app:pods"])
  const [selected, setSelected] = useState<TabId>("list")
  const [palette, setPalette] = useState(false)
  const [query, setQuery] = useState("")
  const [asking, setAsking] = useState<string | null>(null)

  const showTab = (id: TabId) => {
    setTabs((all) => (all.includes(id) ? all : [...all, id]))
    setSelected(id)
  }
  const openApp = (id: string) => {
    const app = model.get(id)
    if (app.state === "untrusted" && variant.TrustDialog) return setAsking(id)
    if (app.state === "stopped") model.start(id)
    showTab(`app:${id}`)
  }
  const closeApp = (id: string) => {
    const tab: TabId = `app:${id}`
    const rest = tabs.filter((each) => each !== tab)
    setTabs(rest)
    if (selected === tab) setSelected(rest.at(-1) ?? "session")
    if (model.get(id).display !== "background") model.stop(id)
  }
  const ctx = { model, openApp, closeApp }
  const { ListPage, AppPage, TrustDialog } = variant
  const asked = asking === null ? null : model.get(asking)

  const items = model.apps.filter((app) =>
    app.name.toLowerCase().includes(query.trim().toLowerCase()),
  )

  return (
    <div className="proto-window">
      <aside className="proto-sidebar">
        <div className="proto-topbar">
          <span className="proto-lights">
            <i />
            <i />
            <i />
          </span>
        </div>
        <div className="proto-project-row">
          <span className="proto-project">
            <span className="proto-creature" aria-hidden="true" />
            ivin
          </span>
          <span className="proto-grow" />
          <Menu
            align="end"
            trigger={<IconButton icon="ellipsis" label="Project actions" size="sm" />}
            items={[
              { label: "Archived sessions", onSelect: () => {} },
              { label: "Mini-apps", onSelect: () => showTab("list") },
              "separator",
              { label: "Change icon", onSelect: () => {} },
              { label: "Close project", onSelect: () => {} },
            ]}
          />
        </div>
        <p className="proto-group">Sessions</p>
        {SESSIONS.map((session) => (
          <div
            key={session.id}
            className="proto-session"
            data-active={(selected === "session" && session.id === "s1") || undefined}
          >
            {session.title}
          </div>
        ))}
        <div className="proto-grow" />
        <button type="button" className="proto-palette-hint" onClick={() => setPalette(true)}>
          <Icon name="search" size={14} />
          Open mini-app…
          <span className="proto-faint">⌘K</span>
        </button>
      </aside>
      <main className="proto-main">
        <div className="proto-tabbar">
          <TabList aria-label="Tabs">
            {tabs.map((tab) => {
              if (tab === "session")
                return (
                  <Tab
                    key={tab}
                    look="bar"
                    selected={selected === tab}
                    icon={<Icon name="message" size={14} />}
                    title="Add a restart button to the pods dashboard"
                    onSelect={() => setSelected(tab)}
                  />
                )
              if (tab === "list")
                return (
                  <Tab
                    key={tab}
                    look="bar"
                    selected={selected === tab}
                    icon={<Icon name="app-window" size={14} />}
                    title="Mini-apps"
                    onSelect={() => setSelected(tab)}
                    close={{
                      label: "Close Mini-apps",
                      onClose: () => {
                        setTabs(tabs.filter((each) => each !== tab))
                        setSelected("session")
                      },
                    }}
                  />
                )
              const app = model.get(tab.slice(4))
              return (
                <Tab
                  key={tab}
                  look="bar"
                  selected={selected === tab}
                  icon={<StateDot app={app} />}
                  title={app.name}
                  onSelect={() => setSelected(tab)}
                  close={{ label: `Close ${app.name}`, onClose: () => closeApp(app.id) }}
                />
              )
            })}
          </TabList>
        </div>
        <div className="proto-card">
          {selected === "session" && <SessionPage />}
          {selected === "list" && <ListPage {...ctx} />}
          {selected.startsWith("app:") && (
            <AppPage key={selected} {...ctx} app={model.get(selected.slice(4))} />
          )}
        </div>
      </main>
      <QuickPick
        open={palette}
        onOpenChange={(open) => {
          setPalette(open)
          if (!open) setQuery("")
        }}
        label="Open mini-app"
        placeholder="Open mini-app…"
        query={query}
        onQueryChange={setQuery}
        items={items.map((app) => ({
          id: app.id,
          label: app.name,
          detail: app.scope === "user" ? "~/.ivin/apps" : stateLine(app),
          leading: <AppIcon app={app} />,
          trailing: <StateDot app={app} />,
        }))}
        onPick={(id) => {
          setPalette(false)
          setQuery("")
          openApp(id)
        }}
      />
      {TrustDialog && asked && (
        <TrustDialog
          {...ctx}
          app={asked}
          onDone={() => {
            setAsking(null)
          }}
        />
      )}
    </div>
  )
}

function SessionPage() {
  return (
    <div className="proto-transcript">
      <div className="proto-column">
        <div className="iv-block iv-block--bubble iv-block--pad-3 proto-bubble">
          Add a restart button to each pod row of the Cluster pods mini-app.
        </div>
        <p className="proto-answer">
          I added a <code>POST /api/pods/:name/restart</code> route to the Hono backend and a
          button on each row. Start the mini-app in edit mode from this session to see it.
        </p>
      </div>
    </div>
  )
}
