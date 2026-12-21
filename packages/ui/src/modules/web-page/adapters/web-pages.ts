import { AGENT_OVERLAY_TOKENS } from "@ivin/contracts/web-page"
import type { DesktopWebPageState } from "../../../core/desktop-bridge.ts"
import "../../../core/desktop-bridge.ts"

type Bridge = Window["ivin"]["webPages"]

// A browser tab or a test has no desktop app, or one that offers only part of the bridge.
export const webPagesBridge = (): Bridge | null =>
  ("ivin" in window ? (window.ivin as Partial<Window["ivin"]>).webPages : undefined) ?? null

// Long enough for a view moving to another placement to mount its page again.
const KEPT_AFTER_RELEASE_MS = 5_000

const states = new Map<string, DesktopWebPageState>()
const listeners = new Map<string, Set<() => void>>()
const holders = new Map<string, number>()
const closing = new Map<string, ReturnType<typeof setTimeout>>()
let listening: { readonly bridge: Bridge; readonly stop: () => void } | null = null

const readLook = () => {
  const style = getComputedStyle(document.documentElement)
  return Object.fromEntries(
    AGENT_OVERLAY_TOKENS.map((name) => [name, style.getPropertyValue(name).trim()]),
  )
}

// The agent's cues over a page are drawn by the desktop app, in the window's theme.
const followTheme = (bridge: Bridge) => {
  const send = () => bridge.setLook?.(readLook())
  send()
  const theme = new MutationObserver(send)
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] })
  const scheme = matchMedia("(prefers-color-scheme: dark)")
  scheme.addEventListener("change", send)
  return () => {
    theme.disconnect()
    scheme.removeEventListener("change", send)
  }
}

const listen = (bridge: Bridge) => {
  if (listening?.bridge === bridge) return
  listening?.stop()
  const stopState = bridge.onState((key, state) => {
    if (!holders.has(key)) return
    states.set(key, state)
    for (const listener of listeners.get(key) ?? []) listener()
  })
  const stopTheme = followTheme(bridge)
  listening = {
    bridge,
    stop: () => {
      stopState()
      stopTheme()
    },
  }
}

export const webPageState = (key: string): DesktopWebPageState | undefined => states.get(key)

export const subscribeWebPage = (key: string, listener: () => void) => {
  const set = listeners.get(key) ?? new Set()
  set.add(listener)
  listeners.set(key, set)
  return () => {
    set.delete(listener)
    if (set.size === 0) listeners.delete(key)
  }
}

// The page stays open while anything holds it, and a moment after the last release when `linger`.
export const holdWebPage = (key: string, linger: boolean): (() => void) => {
  const bridge = webPagesBridge()
  if (bridge !== null) listen(bridge)
  clearTimeout(closing.get(key))
  closing.delete(key)
  holders.set(key, (holders.get(key) ?? 0) + 1)
  let released = false
  return () => {
    if (released) return
    released = true
    const left = (holders.get(key) ?? 1) - 1
    if (left > 0) return void holders.set(key, left)
    const close = () => {
      closing.delete(key)
      if ((holders.get(key) ?? 0) > 0) return
      holders.delete(key)
      states.delete(key)
      bridge?.close(key)
    }
    holders.set(key, 0)
    if (linger) closing.set(key, setTimeout(close, KEPT_AFTER_RELEASE_MS))
    else close()
  }
}
