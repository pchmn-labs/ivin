import { Suspense, lazy } from "react"
import type { SelectionBarProps } from "./selection-bar-popup.tsx"

const SelectionBarPopup = lazy(() => import("./selection-bar-popup.tsx"))

// Nothing shows until its code has loaded.
export function SelectionBar(props: SelectionBarProps) {
  return (
    <Suspense fallback={null}>
      <SelectionBarPopup {...props} />
    </Suspense>
  )
}
