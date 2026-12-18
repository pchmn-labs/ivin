import { BaseWindow, WebContentsView, screen } from "electron"
import { isWebUrl, pageLinkTarget } from "./link-target.ts"
import { parseStoredBounds, placeWindow, type Rect } from "./mini-app-window-bounds.ts"
import { statusOf, statusPageHtml } from "./mini-app-status-page.ts"
import { webPageSession } from "./web-pages.ts"

// `key` is the window's run, as the renderer names it; the rest lets a reloaded renderer hold it again.
export interface MiniAppWindowEntry {
  readonly key: string
  readonly appId: string
  readonly folder: string | null
  readonly project: string | null
}

const entryOf = (value: unknown): MiniAppWindowEntry | null => {
  if (typeof value !== "object" || value === null) return null
  const { key, appId, folder, project } = value as Record<string, unknown>
  const optional = (field: unknown) => typeof field === "string" || field === null
  if (typeof key !== "string" || typeof appId !== "string" || key === "" || appId === "")
    return null
  if (!optional(folder) || !optional(project)) return null
  return { key, appId, folder: folder as string | null, project: project as string | null }
}

interface Open {
  readonly entry: MiniAppWindowEntry
  readonly window: BaseWindow
  readonly view: WebContentsView
  shown: string | null
}

const workAreas = (): Rect[] => {
  const primary = screen.getPrimaryDisplay()
  return [primary, ...screen.getAllDisplays().filter((one) => one.id !== primary.id)].map(
    (display) => display.workArea,
  )
}

export const createMiniAppWindows = (options: {
  readonly appPage: string
  readonly openInSystem: (url: string) => void
  // Never shown, for e2e and `shot`, which still capture it.
  readonly background: boolean
  readonly readBounds: () => string | null
  readonly writeBounds: (text: string) => void
  readonly onChange: (entries: ReadonlyArray<MiniAppWindowEntry>) => void
}) => {
  const { appPage, openInSystem, background, readBounds, writeBounds, onChange } = options
  const windows = new Map<string, Open>()
  let stored: Record<string, Rect> | null = null
  const boundsOf = (appId: string) => (stored ??= parseStoredBounds(readBounds()))[appId]
  const remember = (appId: string, bounds: Rect) => {
    stored = { ...(stored ?? parseStoredBounds(readBounds())), [appId]: bounds }
    writeBounds(`${JSON.stringify(stored, null, 2)}\n`)
  }
  const entries = () => [...windows.values()].map((open) => open.entry)

  const create = (entry: MiniAppWindowEntry) => {
    const bounds = placeWindow(boundsOf(entry.appId), workAreas())
    const window = new BaseWindow({
      ...bounds,
      minWidth: 320,
      minHeight: 240,
      show: false,
    })
    // Like a web page, with the storage every page outside a session shares (ADR-0027).
    const view = new WebContentsView({
      webPreferences: {
        session: webPageSession(null),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: !background,
      },
    })
    window.contentView.addChildView(view)
    const fit = () => {
      const { width, height } = window.getContentBounds()
      view.setBounds({ x: 0, y: 0, width, height })
    }
    fit()
    window.on("resize", fit)
    const contents = view.webContents
    contents.setWindowOpenHandler(({ url }) => {
      if (pageLinkTarget(url, appPage) !== "app") openInSystem(url)
      return { action: "deny" }
    })
    contents.on("will-navigate", (event) => {
      const target = pageLinkTarget(event.url, appPage)
      if (target === "web") return
      event.preventDefault()
      if (target === "system") openInSystem(event.url)
    })
    contents.on("will-redirect", (event) => {
      if (pageLinkTarget(event.url, appPage) !== "web") event.preventDefault()
    })
    window.on("close", () => remember(entry.appId, window.getNormalBounds()))
    window.on("closed", () => {
      if (windows.get(entry.key)?.window === window) windows.delete(entry.key)
      contents.close()
      onChange(entries())
    })
    windows.set(entry.key, { entry, window, view, shown: null })
    if (!background) window.show()
    onChange(entries())
  }

  const load = (open: Open, url: string) => {
    if (open.shown === url) return
    open.shown = url
    // A failure leaves the window on what it showed; the renderer sends the run's next state.
    void open.view.webContents.loadURL(url).catch(() => undefined)
  }

  return {
    // Brings the run's window forward when it is open.
    open: (value: unknown) => {
      const entry = entryOf(value)
      if (entry === null) return
      const open = windows.get(entry.key)
      if (open === undefined) return create(entry)
      if (background) return
      if (open.window.isMinimized()) open.window.restore()
      open.window.show()
      open.window.focus()
    },
    // The mini-app's page once it answers, else the status page main draws.
    show: (key: unknown, content: unknown) => {
      const open = typeof key === "string" ? windows.get(key) : undefined
      if (open === undefined || typeof content !== "object" || content === null) return
      const { url, status } = content as { url?: unknown; status?: unknown }
      const shown = statusOf(status)
      open.window.setTitle(shown.name)
      if (isWebUrl(url)) return load(open, url)
      open.view.setBackgroundColor(shown.colors.background)
      load(open, `data:text/html;charset=utf-8,${encodeURIComponent(statusPageHtml(shown))}`)
    },
    close: (key: unknown) => {
      if (typeof key === "string") windows.get(key)?.window.close()
    },
    closeAll: () => {
      for (const { window } of [...windows.values()]) window.close()
    },
    list: entries,
  }
}

export type MiniAppWindows = ReturnType<typeof createMiniAppWindows>
