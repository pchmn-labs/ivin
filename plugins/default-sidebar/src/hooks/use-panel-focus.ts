import { useEffect, useRef, type RefObject } from "react"
import { useSidebarPanel } from "@ivin/plugin-api/ui"

// In this order: the selected session row, a tree, then what the panel offers first.
// A section heading's buttons, such as Go to session, come after the rows.
const TARGETS = [
  '[aria-current="true"]',
  '[role="tree"]',
  'button:not(.iv-list-section__actions *), input, [tabindex="0"]',
  "button",
]

const WAIT_MS = 3_000

const firstTarget = (panel: HTMLElement | null) => {
  for (const selector of TARGETS) {
    const target = panel?.querySelector<HTMLElement>(selector)
    if (target) return target
  }
  return null
}

const focused = (target: HTMLElement | null) => {
  target?.focus()
  // An inert or hidden target refuses the focus.
  return target !== null && document.activeElement === target
}

// Moves the focus into the shown panel when a key asks for it, waiting for a panel that is still loading.
export function usePanelFocus(panel: RefObject<HTMLElement | null>) {
  const { focusRequested, takeFocusRequest } = useSidebarPanel()
  const stop = useRef(() => {})
  useEffect(() => {
    if (!focusRequested) return
    takeFocusRequest()
    // The panel may have focused one of its own fields as it showed, such as a search it opened.
    if (panel.current?.contains(document.activeElement)) return
    stop.current()
    if (focused(firstTarget(panel.current))) return
    const observer = new MutationObserver(() => {
      if (focused(firstTarget(panel.current))) stop.current()
    })
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["inert", "hidden"],
    })
    const giveUp = setTimeout(() => stop.current(), WAIT_MS)
    stop.current = () => {
      observer.disconnect()
      clearTimeout(giveUp)
    }
  }, [focusRequested, takeFocusRequest, panel])
  useEffect(() => () => stop.current(), [])
}
