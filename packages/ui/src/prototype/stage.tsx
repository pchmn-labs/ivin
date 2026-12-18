import { type ComponentType, type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react"
import { Button, IconButton } from "../core/components/button/button.tsx"
import { Card, CardGrid } from "../core/components/card/card.tsx"
import { Icon } from "../core/components/icon/icon.tsx"
import { Menu, type CoreMenuItem } from "../core/components/menu/menu.tsx"
import { QuickPick } from "../core/components/quick-pick/quick-pick.tsx"
import { Tab, TabList } from "../core/components/tab/tab.tsx"
import { Text } from "../core/components/text/text.tsx"
import "../core/components/block/block.css"
import { type MiniApp, type Model, isUp, stateLine, useMiniApps } from "./model.ts"
import { AppIcon, FakePage, Output, Starting, StateDot, TrustBody, displayWords } from "./parts.tsx"

export interface Ctx {
  readonly model: Model
  // Opens the app the way its `display` says, or in the place asked for.
  readonly openApp: (id: string, where?: "tab" | "window") => void
  readonly showWindow: (id: string) => void
  readonly closeWindow: (id: string) => void
  readonly showOutput: (id: string) => void
  readonly windows: ReadonlyArray<string>
  // Apps asked to open in a window, not yet shown (variants that wait for the page).
  readonly pending: ReadonlyArray<string>
  readonly setPending: (change: (all: ReadonlyArray<string>) => ReadonlyArray<string>) => void
  readonly askTrust: (id: string) => void
}

export interface Variant {
  readonly name: string
  // "now": the window opens at once; "ready": once the mini-app's page answers.
  readonly opens: "now" | "ready"
  // Asked in ivin's window before the run starts; absent, the window asks itself.
  readonly asksTrustInIvin: boolean
  readonly WindowBody: ComponentType<Ctx & { readonly app: MiniApp }>
  // Drawn in the window's title bar, in place of the native title.
  readonly TitleBar?: ComponentType<Ctx & { readonly app: MiniApp }>
  // Drawn over ivin's window, for what happens there while windows open.
  readonly MainOverlay?: ComponentType<Ctx>
}

interface Bounds {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

const DEFAULT_BOUNDS: Bounds = { x: 0, y: 0, width: 560, height: 440 }

type TabId = "session" | "list" | `app:${string}`

export function Stage({ variant }: { variant: Variant }) {
  const model = useMiniApps()
  const [tabs, setTabs] = useState<ReadonlyArray<TabId>>(["session", "list"])
  const [selected, setSelected] = useState<TabId>("list")
  const [windows, setWindows] = useState<ReadonlyArray<string>>([])
  const [pending, setPending] = useState<ReadonlyArray<string>>([])
  const [bounds, setBounds] = useState<Record<string, Bounds>>({})
  const [palette, setPalette] = useState(false)
  const [query, setQuery] = useState("")
  const [asking, setAsking] = useState<string | null>(null)
  const [outputOf, setOutputOf] = useState<string | null>(null)
  const stops = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  const holdersAfter = (id: string, nextTabs: ReadonlyArray<TabId>, nextWindows: ReadonlyArray<string>) =>
    nextTabs.includes(`app:${id}`) || nextWindows.includes(id)

  // A page or window app stops a moment after its last tab or window closes.
  const releaseLater = (id: string, nextTabs: ReadonlyArray<TabId>, nextWindows: ReadonlyArray<string>) => {
    if (holdersAfter(id, nextTabs, nextWindows) || model.get(id).display === "background") return
    clearTimeout(stops.current.get(id))
    stops.current.set(
      id,
      setTimeout(() => {
        if (model.get(id).state !== "untrusted") model.stop(id)
      }, 900),
    )
  }
  const hold = (id: string) => clearTimeout(stops.current.get(id))

  const showTab = (id: TabId) => {
    setTabs((all) => (all.includes(id) ? all : [...all, id]))
    setSelected(id)
  }
  const showWindow = (id: string) => {
    hold(id)
    setPending((all) => all.filter((each) => each !== id))
    setWindows((all) => [...all.filter((each) => each !== id), id])
  }
  const closeWindow = (id: string) => {
    const rest = windows.filter((each) => each !== id)
    setWindows(rest)
    setPending((all) => all.filter((each) => each !== id))
    releaseLater(id, tabs, rest)
  }
  const startIfIdle = (id: string) => {
    const app = model.get(id)
    if (app.state === "stopped" || app.state === "failed") model.start(id)
  }
  const openApp = (id: string, where?: "tab" | "window") => {
    const app = model.get(id)
    const place = where ?? (app.display === "window" ? "window" : "tab")
    hold(id)
    if (place === "tab") {
      if (app.state === "stopped") model.start(id)
      return showTab(`app:${id}`)
    }
    if (windows.includes(id)) return showWindow(id)
    if (app.state === "untrusted" && variant.asksTrustInIvin) {
      if (variant.opens === "now") showWindow(id)
      return setAsking(id)
    }
    startIfIdle(id)
    if (variant.opens === "now" || app.state === "running") showWindow(id)
    else setPending((all) => (all.includes(id) ? all : [...all, id]))
  }
  const closeTab = (tab: TabId) => {
    const rest = tabs.filter((each) => each !== tab)
    setTabs(rest)
    if (selected === tab) setSelected(rest.at(-1) ?? "session")
    if (tab.startsWith("app:")) releaseLater(tab.slice(4), rest, windows)
  }
  const showOutput = (id: string) => {
    showTab("list")
    setOutputOf(id)
  }

  const ctx: Ctx = { model, openApp, showWindow, closeWindow, showOutput, windows, pending, setPending, askTrust: setAsking }
  useEffect(() => {
    const onOpen = (event: Event) => openApp((event as CustomEvent<string>).detail, "window")
    document.addEventListener("proto-open-window", onOpen)
    return () => document.removeEventListener("proto-open-window", onOpen)
  })
  const asked = asking === null ? null : model.get(asking)
  const items = model.apps.filter((app) => app.name.toLowerCase().includes(query.trim().toLowerCase()))
  const MainOverlay = variant.MainOverlay

  return (
    <div className="proto-desktop">
      <div className="proto-desktop__main">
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
            </div>
            <p className="proto-group">Sessions</p>
            <div className="proto-session" data-active={selected === "session" || undefined}>
              Show the bundle size of each chunk
            </div>
            <div className="proto-session">Show failed deploys first</div>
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
                        title="Show the bundle size of each chunk"
                        onSelect={() => setSelected(tab)}
                      />
                    )
                  if (tab === "list")
                    return (
                      <Tab
                        key={tab}
                        look="bar"
                        selected={selected === tab}
                        icon={<Icon name="layout" size={14} />}
                        title="Mini-apps"
                        onSelect={() => setSelected(tab)}
                        close={{ label: "Close Mini-apps", onClose: () => closeTab(tab) }}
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
                      close={{ label: `Close ${app.name}`, onClose: () => closeTab(tab) }}
                    />
                  )
                })}
              </TabList>
            </div>
            <div className="proto-card">
              {selected === "session" && <SessionPage />}
              {selected === "list" && (
                <ListPage ctx={ctx} outputOf={outputOf} onOutput={setOutputOf} />
              )}
              {selected.startsWith("app:") && (
                <TabPage ctx={ctx} app={model.get(selected.slice(4))} />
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
              detail: app.display === "window" ? "Opens in a window" : stateLine(app),
              leading: <AppIcon app={app} />,
              trailing: <StateDot app={app} />,
            }))}
            onPick={(id) => {
              setPalette(false)
              setQuery("")
              openApp(id)
            }}
          />
          {asked && (
            <TrustDialog
              app={asked}
              onCancel={() => {
                setAsking(null)
                if (variant.opens === "now" && asked.state === "untrusted") closeWindow(asked.id)
              }}
              onTrust={() => {
                setAsking(null)
                model.trust(asked.id)
                setTimeout(() => {
                  model.start(asked.id)
                  if (variant.opens === "now") showWindow(asked.id)
                  else setPending((all) => [...all, asked.id])
                }, 0)
              }}
            />
          )}
          {MainOverlay && <MainOverlay {...ctx} />}
        </div>
      </div>
      {windows.map((id, index) => {
        const app = model.get(id)
        const own = bounds[id] ?? {
          ...DEFAULT_BOUNDS,
          x: Math.max(40, window.innerWidth - DEFAULT_BOUNDS.width - 48 - index * 32),
          y: 120 + index * 32,
        }
        return (
          <AppWindow
            key={id}
            ctx={ctx}
            app={app}
            variant={variant}
            bounds={own}
            onBounds={(next) => setBounds((all) => ({ ...all, [id]: next }))}
            onFocus={() => setWindows((all) => [...all.filter((each) => each !== id), id])}
            onClose={() => closeWindow(id)}
          />
        )
      })}
    </div>
  )
}

function AppWindow({
  ctx,
  app,
  variant,
  bounds,
  onBounds,
  onFocus,
  onClose,
}: {
  ctx: Ctx
  app: MiniApp
  variant: Variant
  bounds: Bounds
  onBounds: (bounds: Bounds) => void
  onFocus: () => void
  onClose: () => void
}) {
  const drag = (event: ReactPointerEvent, mode: "move" | "resize") => {
    if ((event.target as HTMLElement).closest("button") && mode === "move") return
    event.preventDefault()
    onFocus()
    const start = { x: event.clientX, y: event.clientY }
    const from = bounds
    const move = (e: PointerEvent) => {
      const dx = e.clientX - start.x
      const dy = e.clientY - start.y
      onBounds(
        mode === "move"
          ? { ...from, x: from.x + dx, y: Math.max(0, from.y + dy) }
          : { ...from, width: Math.max(360, from.width + dx), height: Math.max(260, from.height + dy) },
      )
    }
    const up = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
  }
  const { WindowBody, TitleBar } = variant
  return (
    <section
      className="proto-appwin"
      style={{ left: bounds.x, top: bounds.y, width: bounds.width, height: bounds.height }}
      onPointerDown={onFocus}
      aria-label={`${app.name} window`}
    >
      <header className="proto-appwin__bar" onPointerDown={(e) => drag(e, "move")}>
        <span className="proto-appwin__lights">
          <button type="button" aria-label={`Close ${app.name}`} onClick={onClose} />
          <i />
          <i />
        </span>
        {TitleBar ? (
          <TitleBar {...ctx} app={app} />
        ) : (
          <span className="proto-appwin__title">{nativeTitle(app)}</span>
        )}
      </header>
      <div className="proto-appwin__body">
        <WindowBody {...ctx} app={app} />
      </div>
      <span className="proto-appwin__grip" onPointerDown={(e) => drag(e, "resize")} aria-hidden="true" />
    </section>
  )
}

// What main can write in a native title bar: the page's title once it loads, else the app's name.
export function nativeTitle(app: MiniApp): string {
  return app.state === "running" ? `${app.name}` : `${app.name} — ${stateLine(app)}`
}

function TrustDialog({ app, onCancel, onTrust }: { app: MiniApp; onCancel: () => void; onTrust: () => void }) {
  return (
    <div className="proto-scrim" onPointerDown={onCancel}>
      <div
        className="proto-dialog iv-block iv-block--pad-4"
        role="dialog"
        aria-label={`Run ${app.name}?`}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="proto-dialog__head">
          <AppIcon app={app} size={28} />
          <Text weight="semibold">Run {app.name} in a window?</Text>
        </div>
        <TrustBody app={app} />
        <div className="proto-dialog__actions">
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" onClick={onTrust}>
            Trust and open
          </Button>
        </div>
      </div>
    </div>
  )
}

export function menuItems(ctx: Ctx, app: MiniApp): ReadonlyArray<CoreMenuItem> {
  const { model } = ctx
  const inWindow = app.display === "window"
  return [
    { label: "Open", onSelect: () => ctx.openApp(app.id) },
    inWindow
      ? { label: "Open in a tab", onSelect: () => ctx.openApp(app.id, "tab") }
      : { label: "Open in a window", onSelect: () => ctx.openApp(app.id, "window") },
    "separator",
    isUp(app)
      ? { label: "Stop", onSelect: () => model.stop(app.id) }
      : { label: "Start", disabled: app.state === "untrusted", onSelect: () => model.start(app.id) },
    { label: "Restart", disabled: app.state === "stopped" || app.state === "untrusted", onSelect: () => model.restart(app.id) },
    { label: "Show output", onSelect: () => ctx.showOutput(app.id) },
  ]
}

function ListPage({
  ctx,
  outputOf,
  onOutput,
}: {
  ctx: Ctx
  outputOf: string | null
  onOutput: (id: string | null) => void
}) {
  const shown = outputOf === null ? null : ctx.model.get(outputOf)
  return (
    <div className="proto-list">
      <div className="proto-list__body">
        <CardGrid label="This project">
          {ctx.model.apps
            .filter((app) => app.scope === "project")
            .map((app) => (
              <ListCard key={app.id} ctx={ctx} app={app} onOutput={() => onOutput(app.id)} />
            ))}
        </CardGrid>
        <CardGrid label="Yours">
          {ctx.model.apps
            .filter((app) => app.scope === "user")
            .map((app) => (
              <ListCard key={app.id} ctx={ctx} app={app} onOutput={() => onOutput(app.id)} />
            ))}
        </CardGrid>
      </div>
      {shown && (
        <div className="proto-output-panel">
          <header>
            <Text size="sm" weight="medium">
              {shown.name}
            </Text>
            <Text size="xs" tone="faint">
              {stateLine(shown)}
            </Text>
            <span className="proto-grow" />
            <IconButton icon="x" label="Close output" size="sm" onClick={() => onOutput(null)} />
          </header>
          <Output app={shown} grow />
        </div>
      )}
    </div>
  )
}

function ListCard({ ctx, app, onOutput }: { ctx: Ctx; app: MiniApp; onOutput: () => void }) {
  const failed = app.state === "failed"
  return (
    <Card
      tone={app.state === "untrusted" ? "attention" : failed ? "danger" : "plain"}
      leading={<AppIcon app={app} size={32} />}
      title={app.name}
      description={app.description}
      onSelect={() => ctx.openApp(app.id)}
      footer={
        <>
          <span className="proto-inline">
            <StateDot app={app} />
            <Text size="xs" tone="muted">
              {stateLine(app)}
            </Text>
            {ctx.windows.includes(app.id) && (
              <Text size="xs" tone="faint">
                · In a window
              </Text>
            )}
          </span>
          {failed ? (
            <Button size="sm" variant="ghost" onClick={onOutput}>
              Output
            </Button>
          ) : (
            <Text size="xs" tone="faint">
              {displayWords(app)}
            </Text>
          )}
        </>
      }
      actions={
        <Menu
          align="end"
          trigger={<IconButton icon="ellipsis" label={`${app.name} actions`} size="sm" />}
          items={menuItems(ctx, app)}
        />
      }
    />
  )
}

// The tab as it ships since #770, condensed: the page, or ivin's states around it.
export function TabPage({ ctx, app }: { ctx: Ctx; app: MiniApp }) {
  if (app.state === "running") return <FakePage app={app} />
  if (app.state === "untrusted")
    return (
      <div className="proto-center">
        <div className="proto-center__sheet iv-block iv-block--pad-4">
          <TrustBody app={app} />
          <div className="proto-dialog__actions">
            <Button variant="primary" onClick={() => {
                ctx.model.trust(app.id)
                setTimeout(() => ctx.model.start(app.id), 0)
              }}>
              Trust {app.name}
            </Button>
          </div>
        </div>
      </div>
    )
  if (app.state === "failed")
    return (
      <div className="proto-stack">
        <div className="proto-failed-line">
          <Icon name="circle-alert" size={16} />
          <Text size="sm">{app.name} exited 3 times in a row. ivin stopped restarting it.</Text>
          <span className="proto-grow" />
          <Button size="sm" variant="ghost" onClick={() => ctx.model.restart(app.id)}>
            Retry
          </Button>
        </div>
        <Output app={app} grow />
      </div>
    )
  if (app.state === "stopped")
    return (
      <div className="proto-center">
        <Button variant="primary" onClick={() => ctx.model.start(app.id)}>
          Start {app.name}
        </Button>
      </div>
    )
  return <Starting app={app} />
}

function SessionPage() {
  return (
    <div className="proto-transcript">
      <div className="proto-column">
        <div className="iv-block iv-block--bubble iv-block--pad-3 proto-bubble">
          Make a mini-app that shows the size of each chunk of the last build, against main.
        </div>
        <p className="proto-answer">
          I made <code>.ivin/apps/bundle-size</code> with <code>display: "window"</code>, so it
          opens beside ivin. Open it from Mini-apps or with “Open mini-app…”.
        </p>
      </div>
    </div>
  )
}
