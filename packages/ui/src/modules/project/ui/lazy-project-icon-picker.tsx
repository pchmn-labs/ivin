import type { Project } from "@ivin/contracts/project"
import { Suspense, lazy } from "react"
import type { PickerSide } from "./project-icon-picker.tsx"

const Picker = lazy(() =>
  import("./project-icon-picker.tsx").then((m) => ({ default: m.ProjectIconPicker })),
)

export function LazyProjectIconPicker({
  project,
  anchor,
  side = "bottom",
  onClose,
}: {
  project: Project
  anchor: HTMLElement | null
  side?: PickerSide
  onClose: () => void
}) {
  if (anchor === null) return null
  return (
    <Suspense fallback={null}>
      <Picker project={project} anchor={anchor} side={side} onClose={onClose} />
    </Suspense>
  )
}
