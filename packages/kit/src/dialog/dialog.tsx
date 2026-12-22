import type { DialogProps } from "../types.ts"
import { lazy } from "react"
import { LazyOnOpen } from "../lazy-on-open/lazy-on-open.tsx"

export type { DialogProps }

// For the app's own dialogs: what takes the focus on opening, in place of the first control.
export type FocusedDialogProps = DialogProps & {
  readonly initialFocus?: () => HTMLElement | null
}

const DialogPopup = lazy(() => import("./dialog-popup.tsx"))

export function Dialog(props: FocusedDialogProps) {
  return (
    <LazyOnOpen open={props.open}>
      <DialogPopup {...props} />
    </LazyOnOpen>
  )
}
