import { useRef, useState } from "react"

// A lazy menu replaces its trigger with a new node once it loads, so a trigger remembered on the
// first open is detached by then: find the live one by its label.
const live = (element: HTMLElement | null) => {
  if (element === null || element.isConnected) return element
  const label = element.getAttribute("aria-label")
  return label === null
    ? null
    : document.querySelector<HTMLElement>(`[aria-label="${CSS.escape(label)}"]`)
}

// `rememberTrigger` runs when the menu opens; `changeIcon` is the menu item that asks for the
// picker, which then anchors where the menu was.
export function useProjectIconPicker() {
  const trigger = useRef<HTMLElement | null>(null)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  return {
    anchor,
    close: () => setAnchor(null),
    rememberTrigger: (element: Element | null) => {
      if (element instanceof HTMLElement) trigger.current = element
    },
    changeIcon: {
      label: "Change icon…",
      icon: "image" as const,
      onSelect: () => setAnchor(live(trigger.current)),
    },
  }
}
