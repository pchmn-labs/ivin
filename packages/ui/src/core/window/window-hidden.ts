const update = () =>
  document.documentElement.toggleAttribute(
    "data-window-hidden",
    document.visibilityState === "hidden",
  )

// Not on blur: the window's document also loses focus to a web page laid over it.
export function trackWindowHidden() {
  update()
  document.addEventListener("visibilitychange", update)
}
