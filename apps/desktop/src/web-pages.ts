import type {
  WebPageActionResult,
  WebPageAgentTurn,
  WebPageConsoleMessage,
  WebPageConsoleResult,
  WebPageDriverRequest,
  WebPageEvaluateResult,
  WebPageInfo,
  WebPageNavigationResult,
  WebPageScreenshotResult,
  WebPageSnapshotResult,
  WebPageTextResult,
} from "@ivin/contracts/web-page"
import { app, session as electronSession, WebContentsView, type BrowserWindow } from "electron"
import { agentLabel, type AgentRequest, cursorLabel } from "./agent-label.ts"
import { createAgentOverlay, type AgentOverlay, type CursorPoint } from "./agent-overlay.ts"
import { agentOverlayLookOf, type AgentOverlayLook } from "./agent-overlay-page.ts"
import type { AxRef } from "./ax-tree.ts"
import { browserRequestHeaders, chromeClientHints, chromeUserAgent } from "./browser-identity.ts"
import { WEB_PAGE_NEW_WINDOW, WEB_PAGE_STATE } from "./channels.ts"
import { isWebUrl, pageLinkTarget } from "./link-target.ts"
import {
  cdpClick,
  cdpEvaluate,
  cdpPress,
  cdpReadText,
  cdpScreenshot,
  cdpSnapshot,
  cdpType,
  type BeforeInput,
} from "./web-page-driver.ts"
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
  // What the agent does on the page, shown until a moment after its last call.
  readonly agent: string | null
  // The turn of the agent's last call; the window shows the agent on the page until it ends.
  readonly agentTurn: WebPageAgentTurn | null
}

const MAX_CONSOLE_MESSAGES = 200
const LOAD_TIMEOUT_MS = 30_000
const ACTION_SETTLE_MS = 100
const ACTION_LOAD_TIMEOUT_MS = 15_000
const HEADLESS_BOUNDS = { x: 0, y: 0, width: 1280, height: 800 }
// Keeps the agent's cues between calls, so a run of calls reads as one.
const AGENT_LINGER_MS = 1_200

interface NavigationGuard {
  readonly allowedHosts: ReadonlySet<string>
  blockedUrl: string | null
  readonly onBlocked: (url: string) => void
}

interface Slept {
  readonly entries: Electron.NavigationEntry[]
  readonly index: number
  readonly project: unknown
  // A JPEG data URL of the page as it was hidden.
  readonly look: string | null
  readonly console: WebPageConsoleMessage[]
  readonly agentTurn: WebPageAgentTurn | null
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
  destroyed: boolean
  readonly console: WebPageConsoleMessage[]
  refs: Map<string, AxRef>
  guard: NavigationGuard | null
  agent: string | null
  agentTurn: WebPageAgentTurn | null
  agentTimer: ReturnType<typeof setTimeout> | null
  overlay: AgentOverlay | null
  // Where the agent's cursor last landed, so the next overlay starts from there.
  agentCursor: CursorPoint | null
  // Overlays still fading out after the agent's last call, kept at the page's box until gone.
  readonly fading: Set<AgentOverlay>
  // Keeps delayed script navigations after an agent action within allowed hosts until the user interacts.
  postActionAllowedHosts: ReadonlySet<string> | null
  readonly wakeWaiters: Array<() => void>
}

const isHostAllowed = (url: string, allowedHosts: ReadonlySet<string>) => {
  if (!URL.canParse(url)) return false
  return allowedHosts.has(new URL(url).hostname.toLowerCase())
}

const hostSetOf = (hosts: ReadonlyArray<string>) => new Set(hosts.map((host) => host.toLowerCase()))

const isBlockedByGuard = (page: Page | undefined, url: string): boolean => {
  if (page === undefined) return false
  if (page.guard !== null) {
    if (isHostAllowed(url, page.guard.allowedHosts)) return false
    page.guard.blockedUrl = url
    page.guard.onBlocked(url)
    return true
  }
  return page.postActionAllowedHosts !== null && !isHostAllowed(url, page.postActionAllowedHosts)
}

// At the page's size in CSS pixels: shown only while something covers the page or it wakes, it needs no screen resolution.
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
  const electronUserAgent = electronSession.defaultSession.getUserAgent()
  // Electron sends client hints on subresources only, and Google's sign-in rejects Chrome's UA without Chrome's brands.
  browserSession.webRequest.onBeforeSendHeaders(
    { urls: ["http://*/*", "https://*/*"] },
    ({ url, resourceType, requestHeaders }, callback) => {
      const next = browserRequestHeaders(requestHeaders, {
        url,
        resourceType,
        clientHints,
        electronUserAgent,
      })
      callback(next === null ? {} : { requestHeaders: next })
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
  readonly agentCursorMs: () => number
}) => {
  const { window, appPage, openInSystem, maxLoaded, agentCursorMs } = options
  const pages = new Map<string, Page>()
  const sleeping = new Map<string, Slept>()
  const pageLocks = new Map<string, Promise<unknown>>()
  const activeDrives = new Set<string>()
  let clock = 0
  let look: AgentOverlayLook = {}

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
      agent: page.agent,
      agentTurn: page.agentTurn,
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
    view.setBounds(HEADLESS_BOUNDS)
    pages.set(key, {
      view,
      project,
      failure: null,
      visible: false,
      shownAt: ++clock,
      look: restore?.look ?? null,
      waking: restore !== undefined,
      falling: false,
      destroyed: false,
      console: restore ? [...restore.console] : [],
      refs: new Map(),
      guard: null,
      agent: null,
      agentTurn: restore?.agentTurn ?? null,
      agentTimer: null,
      overlay: null,
      agentCursor: null,
      fading: new Set(),
      postActionAllowedHosts: null,
      wakeWaiters: [],
    })
    window.contentView.addChildView(view)
    const contents = view.webContents
    contents.setBackgroundThrottling(true)
    contents.on("input-event", (_event, inputEvent) => {
      if (activeDrives.has(key)) return
      if (
        inputEvent.type === "mouseDown" ||
        inputEvent.type === "keyDown" ||
        inputEvent.type === "rawKeyDown" ||
        inputEvent.type === "gestureTap"
      ) {
        const page = pages.get(key)
        if (page !== undefined) page.postActionAllowedHosts = null
      }
    })
    contents.setWindowOpenHandler(({ url: opened }) => {
      const target = pageLinkTarget(opened, appPage)
      if (target === "web" && isBlockedByGuard(pages.get(key), opened)) {
        return { action: "deny" }
      }
      // The window picks between this page and the default browser by the user's link rules.
      if (target === "web" && !window.isDestroyed())
        window.webContents.send(WEB_PAGE_NEW_WINDOW, key, opened)
      else if (target === "system") openInSystem(opened)
      return { action: "deny" }
    })
    contents.on("will-navigate", (event) => {
      const target = pageLinkTarget(event.url, appPage)
      if (target !== "web") {
        event.preventDefault()
        if (target === "system") openInSystem(event.url)
        return
      }
      if (isBlockedByGuard(pages.get(key), event.url)) event.preventDefault()
    })
    contents.on("will-redirect", (event) => {
      if (!event.isMainFrame) return
      if (pageLinkTarget(event.url, appPage) !== "web") {
        event.preventDefault()
        return
      }
      if (isBlockedByGuard(pages.get(key), event.url)) event.preventDefault()
    })
    contents.on("console-message", (event) => {
      const page = pages.get(key)
      if (page === undefined) return
      page.console.push({
        level: event.level,
        text: event.message,
        source: event.sourceId,
        line: event.lineNumber,
      })
      if (page.console.length > MAX_CONSOLE_MESSAGES) {
        page.console.splice(0, page.console.length - MAX_CONSOLE_MESSAGES)
      }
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
      if (page !== undefined) {
        page.failure = null
        page.refs.clear()
        page.console.length = 0
      }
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
    showAgent(page)
    for (const resolve of page.wakeWaiters.splice(0)) resolve()
    enforceCap(key)
  }

  const destroy = (key: string) => {
    const page = pages.get(key)
    if (page === undefined) return
    // A page that falls asleep during the linger would otherwise keep its agent state in the window.
    if (page.agent !== null) {
      page.agent = null
      publish(key)
    }
    page.destroyed = true
    pages.delete(key)
    if (page.agentTimer !== null) clearTimeout(page.agentTimer)
    page.overlay?.destroy()
    page.overlay = null
    for (const overlay of page.fading) overlay.destroy()
    page.fading.clear()
    for (const resolve of page.wakeWaiters.splice(0)) resolve()
    if (!page.view.webContents.isDestroyed() && page.view.webContents.debugger.isAttached()) {
      try {
        page.view.webContents.debugger.detach()
      } catch {
        // Already detached or destroyed.
      }
    }
    if (!window.isDestroyed()) window.contentView.removeChildView(page.view)
    if (!page.view.webContents.isDestroyed()) page.view.webContents.close()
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
    if (page === undefined || activeDrives.has(key)) return
    page.falling = true
    // A hidden view still captures its last frame.
    const image = await page.view.webContents.capturePage().catch(() => null)
    if (pages.get(key) !== page || page.visible || activeDrives.has(key)) {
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
      console: [...page.console],
      agentTurn: page.agentTurn,
    })
    destroy(key)
  }

  const ensureAwake = async (key: string, allowedHosts?: ReadonlyArray<string>): Promise<Page> => {
    const allowedSet = allowedHosts ? hostSetOf(allowedHosts) : null
    if (!pages.has(key) && sleeping.has(key)) wake(key, null)
    const page = pages.get(key)
    if (page === undefined || page.destroyed || page.view.webContents.isDestroyed()) {
      throw new Error("Page not found.")
    }
    if (page.waking) {
      let wakeBlocked: string | null = null
      if (allowedSet !== null) {
        page.guard = {
          allowedHosts: allowedSet,
          blockedUrl: null,
          onBlocked: (url) => {
            wakeBlocked = url
          },
        }
      }
      try {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, LOAD_TIMEOUT_MS)
          page.wakeWaiters.push(() => {
            clearTimeout(timer)
            resolve()
          })
        })
      } finally {
        if (allowedSet !== null) page.guard = null
      }
      if (wakeBlocked !== null) {
        throw new Error(
          `Page redirected to ${new URL(wakeBlocked).hostname}, which is not allowed.`,
        )
      }
    }
    if (page.destroyed || page.view.webContents.isDestroyed()) {
      throw new Error("Page was closed.")
    }
    if (allowedSet !== null) {
      const currentUrl = page.view.webContents.getURL()
      if (currentUrl !== "" && !isHostAllowed(currentUrl, allowedSet)) {
        const host = URL.canParse(currentUrl) ? new URL(currentUrl).hostname : currentUrl
        throw new Error(`Page is now on ${host}, which is not allowed.`)
      }
    }
    page.shownAt = ++clock
    return page
  }

  const loadGuarded = async (
    key: string,
    page: Page,
    url: string,
    allowedHosts: ReadonlyArray<string>,
  ): Promise<WebPageNavigationResult> => {
    if (!isWebUrl(url)) throw new Error("Invalid web URL.")
    const contents = page.view.webContents
    if (page.destroyed || contents.isDestroyed()) throw new Error("Page was closed.")
    const allowedSet = hostSetOf(allowedHosts)
    let settle!: (result: WebPageNavigationResult) => void
    let fail!: (error: Error) => void
    const done = new Promise<WebPageNavigationResult>((resolve, reject) => {
      settle = resolve
      fail = reject
    })
    const cleanup = () => {
      clearTimeout(timer)
      page.postActionAllowedHosts = allowedSet
      page.guard = null
      if (!contents.isDestroyed()) {
        contents.off("did-finish-load", onFinish)
        contents.off("did-navigate-in-page", onInPage)
        contents.off("did-fail-load", onFail)
        contents.off("destroyed", onDestroyed)
      }
    }
    const onDestroyed = () => {
      cleanup()
      fail(new Error("Page was closed."))
    }
    const onFinish = () => {
      cleanup()
      settle({ url: contents.getURL(), title: contents.getTitle() })
    }
    const onInPage = (_event: Electron.Event, _url: string, isMainFrame: boolean) => {
      if (!isMainFrame) return
      cleanup()
      settle({ url: contents.getURL(), title: contents.getTitle() })
    }
    const onFail = (
      _event: Electron.Event,
      code: number,
      description: string,
      _url: string,
      isMainFrame: boolean,
    ) => {
      if (!isMainFrame || code === ABORTED) return
      cleanup()
      fail(new Error(description || `ERR_${code}`))
    }
    const onBlocked = (blocked: string) => {
      cleanup()
      settle({ url: contents.getURL(), title: contents.getTitle(), redirectedTo: blocked })
    }
    const timer = setTimeout(() => {
      if (page.destroyed || contents.isDestroyed()) {
        cleanup()
        fail(new Error("Page was closed."))
      } else {
        contents.stop()
        cleanup()
        fail(new Error("Navigation timed out."))
      }
    }, LOAD_TIMEOUT_MS)
    page.guard = { allowedHosts: allowedSet, blockedUrl: null, onBlocked }
    contents.on("did-finish-load", onFinish)
    contents.on("did-navigate-in-page", onInPage)
    contents.on("did-fail-load", onFail)
    contents.once("destroyed", onDestroyed)
    page.failure = null
    void contents.loadURL(url).catch(() => undefined)
    return done
  }

  const runGuardedAction = async <T>(
    page: Page,
    allowedHosts: ReadonlyArray<string>,
    fn: () => Promise<T>,
  ): Promise<{ readonly value: T; readonly navigatedTo?: string }> => {
    const contents = page.view.webContents
    if (page.destroyed || contents.isDestroyed()) throw new Error("Page was closed.")
    let startedLoading = false
    let blockedUrl: string | null = null
    let onBlockedWaiter: ((url: string) => void) | null = null
    const onStartLoading = () => {
      startedLoading = true
    }
    const allowedSet = hostSetOf(allowedHosts)
    page.guard = {
      allowedHosts: allowedSet,
      blockedUrl: null,
      onBlocked: (url) => {
        blockedUrl = url
        onBlockedWaiter?.(url)
      },
    }
    contents.on("did-start-loading", onStartLoading)
    try {
      const value = await fn()
      if (page.destroyed || contents.isDestroyed()) throw new Error("Page was closed.")
      if (blockedUrl === null) {
        await new Promise((resolve) => setTimeout(resolve, ACTION_SETTLE_MS))
      }
      if (page.destroyed || contents.isDestroyed()) throw new Error("Page was closed.")
      if (blockedUrl !== null) return { value, navigatedTo: blockedUrl }
      if (startedLoading && contents.isLoading()) {
        await new Promise<void>((resolve, reject) => {
          const cleanup = () => {
            clearTimeout(timer)
            if (!contents.isDestroyed()) {
              contents.off("did-finish-load", onDone)
              contents.off("did-fail-load", onDone)
              contents.off("destroyed", onDestroyed)
            }
            onBlockedWaiter = null
          }
          const onDone = () => {
            cleanup()
            resolve()
          }
          const onDestroyed = () => {
            cleanup()
            reject(new Error("Page was closed."))
          }
          const timer = setTimeout(() => {
            if (!contents.isDestroyed()) contents.stop()
            onDone()
          }, ACTION_LOAD_TIMEOUT_MS)
          onBlockedWaiter = () => onDone()
          contents.on("did-finish-load", onDone)
          contents.on("did-fail-load", onDone)
          contents.once("destroyed", onDestroyed)
        })
      }
      if (page.destroyed || contents.isDestroyed()) throw new Error("Page was closed.")
      return blockedUrl !== null ? { value, navigatedTo: blockedUrl } : { value }
    } finally {
      if (!contents.isDestroyed()) contents.off("did-start-loading", onStartLoading)
      page.guard = null
      page.postActionAllowedHosts = allowedSet
    }
  }

  const runGuardedRead = async <T>(
    page: Page,
    allowedHosts: ReadonlyArray<string>,
    fn: () => Promise<T>,
  ): Promise<T> => {
    const contents = page.view.webContents
    if (page.destroyed || contents.isDestroyed()) throw new Error("Page was closed.")
    const allowedSet = hostSetOf(allowedHosts)
    let blockedUrl: string | null = null
    let navigated = false
    const onNavigate = () => {
      navigated = true
    }
    page.guard = {
      allowedHosts: allowedSet,
      blockedUrl: null,
      onBlocked: (url) => {
        blockedUrl = url
      },
    }
    contents.on("did-navigate", onNavigate)
    try {
      const value = await fn()
      if (page.destroyed || contents.isDestroyed()) throw new Error("Page was closed.")
      if (blockedUrl !== null) {
        const host = URL.canParse(blockedUrl) ? new URL(blockedUrl).hostname : blockedUrl
        throw new Error(`Page redirected to ${host}, which is not allowed.`)
      }
      const currentUrl = contents.getURL()
      if (currentUrl !== "" && !isHostAllowed(currentUrl, allowedSet)) {
        const host = URL.canParse(currentUrl) ? new URL(currentUrl).hostname : currentUrl
        throw new Error(`Page is now on ${host}, which is not allowed.`)
      }
      if (navigated) throw new Error("Page navigated while reading.")
      return value
    } finally {
      if (!contents.isDestroyed()) contents.off("did-navigate", onNavigate)
      page.postActionAllowedHosts = allowedSet
      page.guard = null
    }
  }

  const refOf = (page: Page, ref: string) => {
    const found = page.refs.get(ref)
    if (found === undefined) {
      throw new Error(`Unknown element ref "${ref}". Call snapshot first to get current refs.`)
    }
    return found
  }

  const onScreen = (page: Page) => page.visible && !page.waking && !page.destroyed

  // The overlay exists while the agent acts on a page on screen, and is shown at the page's box.
  const showAgent = (page: Page) => {
    if (page.agent === null) return
    if (!onScreen(page)) return page.overlay?.setBounds(null)
    if (page.overlay === null) {
      page.overlay = createAgentOverlay({ window, page: page.view.webContents, look })
    }
    page.overlay.setBounds(page.view.getBounds())
  }

  const agentBegins = (page: Page, request: AgentRequest, elementName?: string) => {
    if (page.agentTimer !== null) clearTimeout(page.agentTimer)
    page.agentTimer = null
    page.agent = agentLabel(request, elementName)
    page.agentTurn = request.agentTurn ?? null
    page.overlay?.begin()
    showAgent(page)
    publish(request.key)
  }

  const agentEnds = (key: string) => {
    const page = pages.get(key)
    if (page === undefined || page.agent === null) return
    if (page.agentTimer !== null) clearTimeout(page.agentTimer)
    page.agentTimer = setTimeout(() => {
      page.agentTimer = null
      page.agent = null
      const overlay = page.overlay
      page.overlay = null
      if (overlay !== null) {
        page.fading.add(overlay)
        overlay.end(() => page.fading.delete(overlay))
      }
      publish(key)
    }, AGENT_LINGER_MS)
  }

  const cueFor =
    (page: Page, request: Parameters<typeof cursorLabel>[0]): BeforeInput =>
    async (box) => {
      if (!onScreen(page)) return
      // The box is in the page's CSS pixels; the overlay draws at zoom 1 over the page's view.
      const zoom = page.view.webContents.getZoomFactor()
      const from = page.agentCursor
      const point = {
        x: (box.x + box.width / 2) * zoom,
        y: (box.y + box.height / 2) * zoom,
      }
      page.agentCursor = point
      await page.overlay?.mark({
        ...point,
        label: cursorLabel(request),
        ripple: request.kind !== "press",
        moveMs: agentCursorMs(),
        from,
      })
    }

  const withPageLock = <T>(key: string, fn: () => Promise<T>): Promise<T> => {
    const previous = pageLocks.get(key) ?? Promise.resolve()
    const run = previous
      .catch(() => undefined)
      .then(async () => {
        activeDrives.add(key)
        try {
          return await fn()
        } finally {
          agentEnds(key)
          activeDrives.delete(key)
          enforceCap(key)
        }
      })
    const tracked = run.finally(() => {
      if (pageLocks.get(key) === tracked) pageLocks.delete(key)
    })
    pageLocks.set(key, tracked)
    return tracked
  }

  const driveKeyed = async (request: Exclude<WebPageDriverRequest, { kind: "list" }>) => {
    switch (request.kind) {
      case "close": {
        close(request.key)
        return null
      }
      case "open": {
        if (!pages.has(request.key) && !wake(request.key, null)) {
          create(request.key, null, request.project)
        }
        const page = await ensureAwake(request.key)
        agentBegins(page, request)
        const result = await loadGuarded(request.key, page, request.url, request.allowedHosts)
        publish(request.key)
        return result
      }
      case "navigate": {
        const record = sleeping.get(request.key)
        if (!pages.has(request.key) && record !== undefined) {
          sleeping.delete(request.key)
          create(request.key, null, record.project)
        }
        const page = await ensureAwake(request.key)
        agentBegins(page, request)
        const result = await loadGuarded(request.key, page, request.url, request.allowedHosts)
        publish(request.key)
        return result
      }
      case "snapshot": {
        const page = await ensureAwake(request.key, request.allowedHosts)
        agentBegins(page, request)
        const contents = page.view.webContents
        const { text, refs } = await runGuardedRead(page, request.allowedHosts, () =>
          cdpSnapshot(contents),
        )
        page.refs = refs
        return {
          url: contents.getURL(),
          title: contents.getTitle(),
          snapshot: text,
        } satisfies WebPageSnapshotResult
      }
      case "read_text": {
        const page = await ensureAwake(request.key, request.allowedHosts)
        agentBegins(page, request)
        const contents = page.view.webContents
        const text = await runGuardedRead(page, request.allowedHosts, () => cdpReadText(contents))
        return {
          url: contents.getURL(),
          title: contents.getTitle(),
          text,
        } satisfies WebPageTextResult
      }
      case "screenshot": {
        const page = await ensureAwake(request.key, request.allowedHosts)
        agentBegins(page, request)
        const data = await runGuardedRead(page, request.allowedHosts, () =>
          cdpScreenshot(page.view.webContents),
        )
        // After the capture, so the card is never in the image.
        if (onScreen(page)) page.overlay?.shot()
        return { data, mimeType: "image/png" } satisfies WebPageScreenshotResult
      }
      case "console": {
        const page = await ensureAwake(request.key, request.allowedHosts)
        agentBegins(page, request)
        return {
          url: page.view.webContents.getURL(),
          messages: [...page.console],
        } satisfies WebPageConsoleResult
      }
      case "click": {
        const page = await ensureAwake(request.key, request.allowedHosts)
        const target = refOf(page, request.ref)
        agentBegins(page, request, target.name)
        const { navigatedTo } = await runGuardedAction(page, request.allowedHosts, () =>
          cdpClick(page.view.webContents, target.nodeId, cueFor(page, request)),
        )
        const contents = page.view.webContents
        return {
          url: contents.getURL(),
          title: contents.getTitle(),
          ...(navigatedTo !== undefined ? { navigatedTo } : {}),
        } satisfies WebPageActionResult
      }
      case "type": {
        const page = await ensureAwake(request.key, request.allowedHosts)
        const target = refOf(page, request.ref)
        agentBegins(page, request, target.name)
        const { navigatedTo } = await runGuardedAction(page, request.allowedHosts, () =>
          cdpType(
            page.view.webContents,
            target.nodeId,
            request.text,
            {
              ...(request.clear !== undefined ? { clear: request.clear } : {}),
              ...(request.submit !== undefined ? { submit: request.submit } : {}),
            },
            cueFor(page, request),
          ),
        )
        const contents = page.view.webContents
        return {
          url: contents.getURL(),
          title: contents.getTitle(),
          ...(navigatedTo !== undefined ? { navigatedTo } : {}),
        } satisfies WebPageActionResult
      }
      case "press": {
        const page = await ensureAwake(request.key, request.allowedHosts)
        const target = request.ref !== undefined ? refOf(page, request.ref) : undefined
        agentBegins(page, request, target?.name)
        const { navigatedTo } = await runGuardedAction(page, request.allowedHosts, () =>
          cdpPress(page.view.webContents, request.keyName, target?.nodeId, cueFor(page, request)),
        )
        const contents = page.view.webContents
        return {
          url: contents.getURL(),
          title: contents.getTitle(),
          ...(navigatedTo !== undefined ? { navigatedTo } : {}),
        } satisfies WebPageActionResult
      }
      case "evaluate": {
        const page = await ensureAwake(request.key, request.allowedHosts)
        agentBegins(page, request)
        const { value, navigatedTo } = await runGuardedAction(page, request.allowedHosts, () =>
          cdpEvaluate(page.view.webContents, request.expression),
        )
        return {
          url: page.view.webContents.getURL(),
          result: value,
          ...(navigatedTo !== undefined ? { navigatedTo } : {}),
        } satisfies WebPageEvaluateResult
      }
    }
  }

  const drive = async (request: WebPageDriverRequest): Promise<unknown> => {
    if (request.kind === "list") {
      const result: WebPageInfo[] = []
      for (const [key, page] of pages) {
        if (!key.startsWith(request.prefix)) continue
        result.push({
          key,
          url: page.view.webContents.getURL(),
          title: page.view.webContents.getTitle(),
          sleeping: false,
        })
      }
      for (const [key, record] of sleeping) {
        if (!key.startsWith(request.prefix)) continue
        const entry = record.entries[record.index]
        result.push({
          key,
          url: entry?.url ?? "",
          title: entry?.title ?? "",
          sleeping: true,
        })
      }
      return result
    }
    return withPageLock(request.key, () => driveKeyed(request))
  }

  const enforceCap = (keep: string) => {
    const loaded = [...pages]
      // A waking page has not committed its restored history yet, and a page being driven stays awake.
      .filter(([key, page]) => !page.falling && !page.waking && !activeDrives.has(key))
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
        page.overlay?.setBounds(null)
        for (const overlay of page.fading) overlay.destroy()
        page.fading.clear()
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
      showAgent(page)
      for (const overlay of page.fading) overlay.setBounds(page.view.getBounds())
    },
    navigate: (key: string, url: unknown) => {
      if (!isWebUrl(url)) return
      const existing = pages.get(key)
      if (existing !== undefined) existing.postActionAllowedHosts = null
      const record = sleeping.get(key)
      if (pages.has(key) || record === undefined) return load(key, url)
      // The address replaces the history a sleeping page kept.
      sleeping.delete(key)
      create(key, url, record.project)
    },
    act: (key: string, action: unknown) => {
      const page = pages.get(key)
      const contents = page?.view.webContents
      if (page === undefined || contents === undefined) return
      page.postActionAllowedHosts = null
      if (action === "back") contents.navigationHistory.goBack()
      else if (action === "forward") contents.navigationHistory.goForward()
      else if (action === "reload") {
        page.failure = null
        contents.reload()
      } else if (action === "stop") contents.stop()
      else if (action === "focus") contents.focus()
    },
    // A data URL of what the page shows, drawn in its place while an overlay of the window covers it.
    capture: async (key: string): Promise<string | null> => {
      const page = pages.get(key)
      if (page === undefined) return null
      if (page.waking) return page.look
      const image = await page.view.webContents.capturePage().catch(() => null)
      return image === null || image.isEmpty() ? null : lookOf(image, page.view.getBounds().width)
    },
    // The window's tokens the agent's overlays draw with.
    setLook: (value: unknown) => {
      look = agentOverlayLookOf(value)
      for (const page of pages.values()) page.overlay?.setLook(look)
    },
    close,
    closeAll: () => {
      sleeping.clear()
      for (const key of pages.keys()) destroy(key)
    },
    drive,
  }
}

export type WebPages = ReturnType<typeof createWebPages>
