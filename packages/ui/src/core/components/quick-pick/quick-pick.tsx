import type { KeyHintsProps, QuickPickItem, QuickPickProps } from "@ivin/plugin-api/ui"
import { lazy, type KeyboardEvent, type ReactNode } from "react"
import { LazyOnOpen } from "../lazy-on-open/lazy-on-open.tsx"

export type { QuickPickProps }

export interface CoreQuickPickItem extends QuickPickItem {
  // In place of the file icon; null draws nothing.
  readonly leading?: ReactNode
  // Right after the label, such as a pill.
  readonly badge?: ReactNode
  // At the row's right end.
  readonly trailing?: ReactNode
  // A faint caption drawn above the row, opening a section of the list.
  readonly caption?: { readonly label: string; readonly note?: string }
}

export interface CoreQuickPickProps extends Omit<QuickPickProps, "items" | "footer"> {
  readonly items: ReadonlyArray<CoreQuickPickItem>
  readonly footer?: ReactNode
  readonly hints?: KeyHintsProps["hints"]
  // Draws each row's detail in the body font rather than mono.
  readonly plainDetail?: boolean
  // In place of the magnifier, before the field.
  readonly head?: ReactNode
  // The row highlighted when the items change, rather than the first.
  readonly highlight?: string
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
