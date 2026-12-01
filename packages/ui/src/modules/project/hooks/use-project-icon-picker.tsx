import type { Project } from "@ivin/contracts/project"
import { useRef, useState } from "react"
import { ProjectIconPicker, type PickerSide } from "../ui/project-icon-picker.tsx"

// `rememberTrigger` runs when the menu opens, `changeIcon` is the menu item that opens the picker
// where the menu was, and `picker` goes anywhere in the same component.
export function useProjectIconPicker(project: Project, side: PickerSide = "bottom") {
  const trigger = useRef<HTMLElement | null>(null)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  return {
    rememberTrigger: (element: Element | null) => {
      if (element instanceof HTMLElement) trigger.current = element
    },
    changeIcon: {
      label: "Change icon…",
      icon: "image" as const,
      onSelect: () => setAnchor(trigger.current),
    },
    picker:
      anchor === null ? null : (
        <ProjectIconPicker
          project={project}
          anchor={anchor}
          side={side}
          onClose={() => setAnchor(null)}
        />
      ),
  }
}
