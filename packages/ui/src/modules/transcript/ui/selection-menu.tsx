import { Suspense, lazy } from "react"
import type { SelectionMenuProps } from "./selection-menu-popup.tsx"

const SelectionMenuPopup = lazy(() => import("./selection-menu-popup.tsx"))

// Nothing shows until its code has loaded.
export function SelectionMenu(props: SelectionMenuProps) {
  return (
    <Suspense fallback={null}>
      <SelectionMenuPopup {...props} />
    </Suspense>
  )
}
