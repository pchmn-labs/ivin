import { app, session as electronSession, WebContentsView, type BrowserWindow } from "electron"
import { chromeClientHints, chromeUserAgent, takesClientHints } from "./browser-identity.ts"
import { WEB_PAGE_NEW_WINDOW, WEB_PAGE_STATE } from "./channels.ts"
import { isWebUrl, pageLinkTarget } from "./link-target.ts"
import { webPagePartition } from "./web-page-partition.ts"
import { pagesToSleep } from "./web-page-sleep.ts"

export interface WebPageBounds {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export type WebPageAction = "back" | "forward" | "reload" | "stop" | "focus"

export interface WebPageState {
  readonly url: string
  readonly title: string
  readonly canGoBack: boolean
  readonly canGoForward: boolean
  readonly loading: boolean
  // Chromium's error name for the page that failed to load, such as `ERR_NAME_NOT_RESOLVED`.
  readonly failure: string | null
  // Loading again after sleeping; the view stays hidden until it loads, so the window draws the page's last look.
  readonly waking: boolean
}

interface Slept {
  readonly entries: Electron.NavigationEntry[]
  readonly index: number
  readonly project: unknown
  // A JPEG data URL of the page as it was hidden.
  readonly look: string | null
}

interface Page {
  readonly view: WebContentsView
  readonly project: unknown
  failure: string | null
  visible: boolean
  shownAt: number
  look: string | null
  waking: boolean
  falling: boolean
}

// At the page's size in CSS pixels: drawn dimmed under a label, it needs no screen resolution.
const lookOf = (image: Electron.NativeImage, width: number) => {
  const scaled = width > 0 && image.getSize().width > width ? image.resize({ width }) : image
  return `data:image/jpeg;base64,${scaled.toJPEG(70).toString("base64")}`
}

const isBounds = (value: unknown): value is WebPageBounds => {
  if (typeof value !== "object" || value === null) return false
  const { x, y, width, height } = value as Record<string, unknown>
  return [x, y, width, height].every((n) => typeof n === "number" && Number.isFinite(n))
}

const presentPagesAsChrome = () => {
  const native = app.userAgentFallback
  const chrome = chromeUserAgent(native)
  if (chrome === native) return
  // The window's session follows the fallback unless pinned to its own.
  electronSession.defaultSession.setUserAgent(native)
  // Not the session's user agent: workers read only this fallback, and a page would have two identities.
  app.userAgentFallback = chrome
}

const setUp = new Set<string>()

// Every web page and mini-app window of a storage shares its session and the headers it sends.
export const webPageSession = (project: unknown) => {
  const partition = webPagePartition(project)
  const browserSession = electronSession.fromPartition(partition)
  if (setUp.has(partition)) return browserSession
  setUp.add(partition)
  const clientHints = chromeClientHints(process.versions.chrome, process.platform)
  browserSession.webRequest.onBeforeSendHeaders(
    { urls: ["http://*/*", "https://*/*"] },
    ({ url, resourceType, requestHeaders }, callback) => {
      const navigation = resourceType === "mainFrame" || resourceType === "subFrame"
      const hasHints = Object.keys(requestHeaders).some(
        (name) => name.toLowerCase() === "sec-ch-ua",
      )
      // Electron sends client hints on subresources only, and some sites refuse a navigation without them.
      callback(
        navigation && !hasHints && takesClientHints(url)
          ? { requestHeaders: { ...requestHeaders, ...clientHints } }
          : {},
      )
    },
  )
  browserSession.setPermissionRequestHandler((_contents, permission, grant) =>
    grant(permission === "clipboard-sanitized-write"),
  )
  return browserSession
}

// Chromium reports a navigation the page replaced or the user stopped as aborted; it is no failure.
const ABORTED = -3

export const createWebPages = (options: {
  readonly window: BrowserWindow
  readonly appPage: string
  readonly openInSystem: (url: string) => void
  readonly maxLoaded: () => number
}) => {
  const { window, appPage, openInSystem, maxLoaded } = options
  const pages = new Map<string, Page>()
  const sleeping = new Map<string, Slept>()
  let clock = 0

  presentPagesAsChrome()

  const stateOf = (key: string): WebPageState | null => {
    const page = pages.get(key)
    if (page === undefined) return null
    const contents = page.view.webContents
    return {
      url: contents.getURL(),
      title: contents.getTitle(),
      canGoBack: contents.navigationHistory.canGoBack(),
      canGoForward: contents.navigationHistory.canGoForward(),
      loading: contents.isLoading(),
      failure: page.failure,
      waking: page.waking,
    }
  }
  const publish = (key: string) => {
    const state = stateOf(key)
    if (state !== null && !window.isDestroyed()) window.webContents.send(WEB_PAGE_STATE, key, state)
  }

  const load = (key: string, url: string) => {
    const page = pages.get(key)
    if (page === undefined || !isWebUrl(url)) return
    page.failure = null
    // A failure is reported through `did-fail-load`.
    void page.view.webContents.loadURL(url).catch(() => undefined)
  }

  const create = (key: string, url: string | null, project: unknown, restore?: Slept) => {
    const view = new WebContentsView({
      webPreferences: {
        session: webPageSession(project),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    })
    view.setVisible(false)
    pages.set(key, {
      view,
      project,
      failure: null,
      visible: false,
      shownAt: ++clock,
      look: restore?.look ?? null,
      waking: restore !== undefined,
      falling: false,
    })
    window.contentView.addChildView(view)
    const contents = view.webContents
    contents.setBackgroundThrottling(true)
    contents.setWindowOpenHandler(({ url: opened }) => {
      const target = pageLinkTarget(opened, appPage)
      // The window picks between this page and the default browser by the user's link rules.
      if (target === "web" && !window.isDestroyed())
        window.webContents.send(WEB_PAGE_NEW_WINDOW, key, opened)
      else if (target === "system") openInSystem(opened)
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
    contents.on("did-fail-load", (_event, code, description, _url, isMainFrame) => {
      if (!isMainFrame || code === ABORTED) return
      const page = pages.get(key)
      if (page !== undefined) page.failure = description || `ERR_${code}`
      woken(key)
      publish(key)
    })
    contents.on("did-start-loading", () => {
      const page = pages.get(key)
      if (page !== undefined) page.failure = null
      publish(key)
    })
    for (const event of [
      "did-stop-loading",
      "did-navigate",
      "did-navigate-in-page",
      "page-title-updated",
    ] as const) {
      contents.on(event as "did-stop-loading", () => publish(key))
    }
    if (restore !== undefined) {
      const { entries, index } = restore
      const done = () => {
        woken(key)
        publish(key)
      }
      void contents.navigationHistory.restore({ entries, index }).then(done, done)
    } else if (url !== null) load(key, url)
    enforceCap(key)
  }

  const woken = (key: string) => {
    const page = pages.get(key)
    if (page === undefined || !page.waking) return
    page.waking = false
    page.look = null
    page.view.setVisible(page.visible)
    enforceCap(key)
  }

  const destroy = (key: string) => {
    const page = pages.get(key)
    if (page === undefined) return
    pages.delete(key)
    if (!window.isDestroyed()) window.contentView.removeChildView(page.view)
    page.view.webContents.close()
  }

  const close = (key: string) => {
    sleeping.delete(key)
    destroy(key)
  }

  const wake = (key: string, url: string | null) => {
    const record = sleeping.get(key)
    if (record === undefined) return false
    sleeping.delete(key)
    create(key, url, record.project, record)
    return true
  }

  const fallAsleep = async (key: string) => {
    const page = pages.get(key)
    if (page === undefined) return
    page.falling = true
    // A hidden view still captures its last frame.
    const image = await page.view.webContents.capturePage().catch(() => null)
    if (pages.get(key) !== page || page.visible) {
      page.falling = false
      // Shown again while capturing: the show counted without this page.
      if (pages.get(key) === page) enforceCap(key)
      return
    }
    const { navigationHistory } = page.view.webContents
    const entries = navigationHistory.getAllEntries()
    // With no history to restore, a closed page could not come back: it stays loaded.
    if (entries.length === 0) {
      page.falling = false
      return
    }
    sleeping.set(key, {
      entries,
      index: navigationHistory.getActiveIndex(),
      project: page.project,
      look: image === null || image.isEmpty() ? null : lookOf(image, page.view.getBounds().width),
    })
    destroy(key)
  }

  const enforceCap = (keep: string) => {
    const loaded = [...pages]
      // A waking page has not committed its restored history yet.
      .filter(([, page]) => !page.falling && !page.waking)
      .map(([key, page]) => ({ key, visible: page.visible, shownAt: page.shownAt }))
    for (const key of pagesToSleep(loaded, maxLoaded(), keep)) void fallAsleep(key)
  }

  return {
    // A page already open keeps its storage, whatever `project` says now.
    open: (key: unknown, url: unknown, project: unknown) => {
      if (typeof key !== "string") return
      // A page opened blank finds its kept page, but creates none until it has an address.
      if (!pages.has(key) && !wake(key, isWebUrl(url) ? url : null) && isWebUrl(url))
        create(key, url, project)
      publish(key)
    },
    // Bounds in the window's CSS pixels; null hides the page.
    setBounds: (key: string, bounds: unknown) => {
      const shown = isBounds(bounds) && bounds.width > 0 && bounds.height > 0
      // Hiding a sleeping page leaves it asleep.
      if (shown && !pages.has(key)) wake(key, null)
      const page = pages.get(key)
      if (page === undefined) return
      if (!shown) {
        page.visible = false
        page.view.setVisible(false)
        return
      }
      const zoom = window.webContents.getZoomFactor()
      page.view.setBounds({
        x: Math.round(bounds.x * zoom),
        y: Math.round(bounds.y * zoom),
        width: Math.round(bounds.width * zoom),
        height: Math.round(bounds.height * zoom),
      })
      page.view.setVisible(!page.waking)
      page.shownAt = ++clock
      if (!page.visible) {
        page.visible = true
        enforceCap(key)
      }
    },
    navigate: (key: string, url: unknown) => {
      if (!isWebUrl(url)) return
      const record = sleeping.get(key)
      if (pages.has(key) || record === undefined) return load(key, url)
      // The address replaces the history a sleeping page kept.
      sleeping.delete(key)
      create(key, url, record.project)
    },
    act: (key: string, action: unknown) => {
      const contents = pages.get(key)?.view.webContents
      if (contents === undefined) return
      if (action === "back") contents.navigationHistory.goBack()
      else if (action === "forward") contents.navigationHistory.goForward()
      else if (action === "reload") {
        const page = pages.get(key)!
        page.failure = null
        contents.reload()
      } else if (action === "stop") contents.stop()
      else if (action === "focus") contents.focus()
    },
    // A PNG data URL of what the page shows, drawn in its place while an overlay of the window covers it.
    capture: async (key: string): Promise<string | null> => {
      const page = pages.get(key)
      if (page === undefined) return null
      if (page.waking) return page.look
      const image = await page.view.webContents.capturePage().catch(() => null)
      return image === null || image.isEmpty() ? null : image.toDataURL()
    },
    close,
    closeAll: () => {
      sleeping.clear()
      for (const key of pages.keys()) destroy(key)
    },
  }
}

export type WebPages = ReturnType<typeof createWebPages>
