import { useSyncExternalStore } from "react"

const bridge: Partial<Window["ivin"]> | null = "ivin" in window ? window.ivin : null

let focused = document.hasFocus()
const listeners = new Set<() => void>()
const set = (next: boolean) => {
  if (next === focused) return
  focused = next
  for (const listener of listeners) listener()
}

// The document's own focus is lost to a web page view inside the window, so the desktop app's is preferred.
if (bridge?.onWindowFocus && bridge.getWindowFocused) {
  bridge.onWindowFocus(set)
  void bridge.getWindowFocused().then(set)
} else {
  window.addEventListener("focus", () => set(true))
  window.addEventListener("blur", () => set(false))
}

const subscribe = (onChange: () => void) => {
  listeners.add(onChange)
  return () => listeners.delete(onChange)
}

export const useWindowFocused = () =>
  useSyncExternalStore(
    subscribe,
    () => focused,
    () => true,
  )
