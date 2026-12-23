const STYLE_ID = "iv-themes"

let version = 0
const listeners = new Set<() => void>()
let stop: (() => void) | null = null

const changed = () => {
  version++
  for (const listener of listeners) listener()
}

const start = () => {
  const forced = new MutationObserver(changed)
  forced.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] })
  const scheme = matchMedia("(prefers-color-scheme: dark)")
  scheme.addEventListener("change", changed)
  return () => {
    forced.disconnect()
    scheme.removeEventListener("change", changed)
  }
}

export const themeVersion = () => version

// Calls the listener once the `--iv-` variables have new values: another theme, or the other scheme.
export const watchTheme = (listener: () => void): (() => void) => {
  stop ??= start()
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    stop?.()
    stop = null
  }
}

export const showThemeCss = (css: string): void => {
  const present = document.getElementById(STYLE_ID)
  if ((present?.textContent ?? "") === css) return
  const style = present ?? document.createElement("style")
  style.id = STYLE_ID
  style.textContent = css
  if (present === null) document.head.append(style)
  changed()
}
