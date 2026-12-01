import { useRef, useState } from "react"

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
      onSelect: () => setAnchor(trigger.current),
    },
  }
}
