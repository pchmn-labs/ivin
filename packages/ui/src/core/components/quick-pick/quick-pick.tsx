import type { KeyHintsProps, QuickPickItem, QuickPickProps } from "@ivin/plugin-api/ui"
import { lazy, type KeyboardEvent, type ReactNode, type RefObject } from "react"
import { LazyOnOpen } from "@ivin/kit"

export type { QuickPickProps }

export interface CoreQuickPickItem extends QuickPickItem {
  // In place of the file icon; null draws nothing.
  readonly leading?: ReactNode
  // Right after the label, such as a pill.
  readonly badge?: ReactNode
  readonly trailing?: ReactNode
  // Dims the row's icon and title (for inactive sessions).
  readonly muted?: boolean
  // A faint caption drawn above the row, opening a section of the list.
  readonly caption?: { readonly label: string; readonly note?: string }
}

export interface CoreQuickPickProps extends Omit<QuickPickProps, "items" | "footer"> {
  readonly items: ReadonlyArray<CoreQuickPickItem>
  readonly footer?: ReactNode
  readonly hints?: KeyHintsProps["hints"]
  // Draws each row's detail in the body font rather than mono.
  readonly plainDetail?: boolean
  readonly head?: ReactNode
  // Shown above the list without hiding it, such as a failed source with Retry.
  readonly notice?: ReactNode
  // The row highlighted when the items change, rather than the first.
  readonly highlight?: string
  // Runs when the highlighted row changes.
  readonly onHighlightChange?: (id: string | undefined) => void
  // The field's input, so a caller can give it back the focus after a notice button unmounts.
  readonly inputRef?: RefObject<HTMLInputElement | null>
  // Runs before the field's own keys; `preventDefault` skips them.
  readonly onFieldKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void
  // Returns true when it handled Escape, which then keeps the popup open.
  readonly onEscape?: () => boolean
  // False leaves the focus where the caller puts it on close.
  readonly returnFocus?: boolean
}

const QuickPickPopup = lazy(() => import("./quick-pick-popup.tsx"))

export function QuickPick(props: CoreQuickPickProps) {
  return (
    <LazyOnOpen open={props.open}>
      <QuickPickPopup {...props} />
    </LazyOnOpen>
  )
}
