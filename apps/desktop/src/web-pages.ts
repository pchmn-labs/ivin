import { app, session as electronSession, WebContentsView, type BrowserWindow } from "electron"
import { chromeClientHints, chromeUserAgent, takesClientHints } from "./browser-identity.ts"
import { WEB_PAGE_NEW_WINDOW, WEB_PAGE_STATE } from "./channels.ts"
import { isWebUrl, pageLinkTarget } from "./link-target.ts"
import { webPagePartition } from "./web-page-partition.ts"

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

// Chromium reports a navigation the page replaced or the user stopped as aborted; it is no failure.
const ABORTED = -3

export const createWebPages = (options: {
  readonly window: BrowserWindow
  readonly appPage: string
  readonly openInSystem: (url: string) => void
}) => {
  const { window, appPage, openInSystem } = options
  const pages = new Map<string, { view: WebContentsView; failure: string | null }>()

  presentPagesAsChrome()
  const clientHints = chromeClientHints(process.versions.chrome, process.platform)
  const setUp = new Set<string>()
  const sessionOf = (project: unknown) => {
    const partition = webPagePartition(project)
    const browserSession = electronSession.fromPartition(partition)
    if (setUp.has(partition)) return browserSession
    setUp.add(partition)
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

  const create = (key: string, url: string, project: unknown) => {
    const view = new WebContentsView({
      webPreferences: {
        session: sessionOf(project),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    })
    view.setVisible(false)
    pages.set(key, { view, failure: null })
    window.contentView.addChildView(view)
    const contents = view.webContents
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
    load(key, url)
  }

  const close = (key: string) => {
    const page = pages.get(key)
    if (page === undefined) return
    pages.delete(key)
    if (!window.isDestroyed()) window.contentView.removeChildView(page.view)
    page.view.webContents.close()
  }

  return {
    // A page already open keeps its storage, whatever `project` says now.
    open: (key: unknown, url: unknown, project: unknown) => {
      if (typeof key !== "string") return
      // A page opened blank finds its kept page, but creates none until it has an address.
      if (!pages.has(key) && isWebUrl(url)) create(key, url, project)
      publish(key)
    },
    // Bounds in the window's CSS pixels; null hides the page.
    setBounds: (key: string, bounds: unknown) => {
      const page = pages.get(key)
      if (page === undefined) return
      if (!isBounds(bounds) || bounds.width <= 0 || bounds.height <= 0) {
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
      page.view.setVisible(true)
    },
    navigate: (key: string, url: unknown) => {
      if (isWebUrl(url)) load(key, url)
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
      const image = await page.view.webContents.capturePage().catch(() => null)
      return image === null || image.isEmpty() ? null : image.toDataURL()
    },
    close,
    closeAll: () => {
      for (const key of pages.keys()) close(key)
    },
  }
}

export type WebPages = ReturnType<typeof createWebPages>
