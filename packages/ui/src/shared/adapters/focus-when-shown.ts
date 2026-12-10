const WAIT_MS = 3_000

const focusAndConfirm = (target: HTMLElement | null) => {
  target?.focus()
  // An inert or hidden target refuses the focus.
  return target !== null && document.activeElement === target
}

export const firstMatch = (
  container: ParentNode | null | undefined,
  selectors: ReadonlyArray<string>,
): HTMLElement | null => {
  for (const selector of selectors) {
    const target = container?.querySelector<HTMLElement>(selector)
    if (target) return target
  }
  return null
}

export const caretAtEnd = (target: HTMLElement) => {
  if (!target.isContentEditable || target.contains(getSelection()?.anchorNode ?? null)) return
  getSelection()?.selectAllChildren(target)
  getSelection()?.collapseToEnd()
}

// Waits for a target still loading or hidden; `meanwhile` holds the focus until it comes, unless the user moves it.
export const focusWhenShown = (
  find: () => HTMLElement | null,
  {
    meanwhile = () => null,
    onFocus = () => {},
  }: {
    readonly meanwhile?: () => HTMLElement | null
    readonly onFocus?: (target: HTMLElement) => void
  } = {},
): (() => void) => {
  const tryFocus = () => {
    const target = find()
    if (!focusAndConfirm(target)) return false
    onFocus(target!)
    return true
  }
  if (tryFocus()) return () => {}
  const holder = meanwhile()
  const held = focusAndConfirm(holder)
  const stop = () => {
    observer.disconnect()
    clearTimeout(giveUp)
  }
  const observer = new MutationObserver(() => {
    if (held && document.activeElement !== holder) return stop()
    if (tryFocus()) stop()
  })
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["inert", "hidden"],
  })
  const giveUp = setTimeout(stop, WAIT_MS)
  return stop
}
