import { systemPreferences, WebContentsView, type BrowserWindow, type WebContents } from "electron"
import { agentOverlayHtml, GLIDE_MS, lookCss, type AgentOverlayLook } from "./agent-overlay-page.ts"

export interface CursorPoint {
  readonly x: number
  readonly y: number
}

export interface AgentTarget extends CursorPoint {
  readonly label: string
  // Shows a ripple where the cursor lands.
  readonly ripple: boolean
  // Where a cursor not drawn yet starts from; null for the page's center.
  readonly from: CursorPoint | null
}

const PRESS_MS = 120
// The least time the cursor rests on a target before it leaves for the next one.
const REST_MS = 600
const READY_TIMEOUT_MS = 1_000
const FADE_MS = 350
const SHOT_MS = 1_600

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const reducedMotion = () => {
  try {
    return systemPreferences.getAnimationSettings().prefersReducedMotion
  } catch {
    return false
  }
}

// Draws the agent's actions over one web page, in a view of its own with no preload and no Node.
export const createAgentOverlay = (options: {
  readonly window: BrowserWindow
  readonly page: WebContents
  readonly look: AgentOverlayLook
}) => {
  const { window, page } = options
  const view = new WebContentsView({
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  })
  view.setBackgroundColor("#00000000")
  view.setVisible(false)
  window.contentView.addChildView(view)
  const contents = view.webContents
  // The page keeps the keyboard: the agent's typing and the user's keys go to it.
  contents.on("focus", () => {
    if (!page.isDestroyed()) page.focus()
  })
  contents.setWindowOpenHandler(() => ({ action: "deny" }))
  contents.on("will-navigate", (event) => event.preventDefault())
  const ready = contents
    .loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(agentOverlayHtml(options.look))}`)
    .then(
      () => true,
      () => false,
    )
  let destroyed = false
  let shotEnds = 0
  let restEnds = 0

  const run = async (call: string) => {
    const loaded = await Promise.race([ready, sleep(READY_TIMEOUT_MS).then(() => false)])
    if (!loaded || destroyed || contents.isDestroyed()) return false
    await contents.executeJavaScript(call).catch(() => undefined)
    return true
  }

  const destroy = () => {
    if (destroyed) return
    destroyed = true
    if (!window.isDestroyed()) window.contentView.removeChildView(view)
    if (!contents.isDestroyed()) contents.close()
  }

  void run("agent.begin()")

  return {
    // In the window's device pixels, as the page's own view; null hides it.
    setBounds: (bounds: Electron.Rectangle | null) => {
      if (destroyed) return
      if (bounds !== null) view.setBounds(bounds)
      view.setVisible(bounds !== null)
    },
    setLook: (look: AgentOverlayLook) => void run(`agent.look(${JSON.stringify(lookCss(look))})`),
    begin: () => void run("agent.begin()"),
    // Resolves once the cursor has landed on the target, so the page reacts after the cue.
    mark: async (target: AgentTarget) => {
      if (!view.getVisible()) return
      const still = reducedMotion()
      if (!still) await sleep(Math.max(0, restEnds - Date.now()))
      const shown = await run(`agent.mark(${JSON.stringify(target)})`)
      if (!shown || still) return
      await sleep(GLIDE_MS + PRESS_MS)
      restEnds = Date.now() + REST_MS
    },
    shot: () => {
      if (!view.getVisible()) return
      shotEnds = Date.now() + SHOT_MS
      void run("agent.shot()")
    },
    // Fades the cues, then removes the view and gives the mouse back to the page.
    end: (onGone: () => void) => {
      void run("agent.end()")
      setTimeout(
        () => {
          destroy()
          onGone()
        },
        Math.max(FADE_MS, shotEnds - Date.now()),
      )
    },
    destroy,
  }
}

export type AgentOverlay = ReturnType<typeof createAgentOverlay>
