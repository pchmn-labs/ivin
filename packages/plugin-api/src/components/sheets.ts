import type { ReactNode } from "react"
import { hostComponent } from "./define-component.ts"
import type { IconName, SignalTone } from "./marks.ts"

export interface KeyHintsProps {
  readonly hints: ReadonlyArray<{ readonly key: string; readonly label: string }>
}

export interface ActionSheetProps {
  // `danger` is announced as an alert.
  readonly tone?: SignalTone | "danger" | "neutral"
  readonly icon?: IconName
  readonly title: string
  readonly detail?: string
  // On the right of the title row, such as `Steps`.
  readonly aside?: ReactNode
  readonly hint?: string
  // A footer: the key hints on the left, the actions on the right.
  readonly keys?: KeyHintsProps["hints"]
  // Faint text on the footer's left, in place of the key hints.
  readonly note?: string
  readonly actions?: ReactNode
  readonly children?: ReactNode
  readonly "data-testid"?: string
}

export interface LineSheetMark {
  readonly id: string
  readonly mark: ReactNode
  readonly muted?: boolean
}

// One line docked on the composer that says what else goes on beside the session.
export interface LineSheetProps {
  readonly icon: IconName
  // Counts what the line stands for, such as "3 child sessions".
  readonly label: string
  // The first 6 show while the line is folded, then how many more there are; only the first beside a `title`.
  readonly marks?: ReadonlyArray<LineSheetMark>
  // Names the only item, in place of the marks of several.
  readonly title?: string
  // On the right of `title`.
  readonly meta?: ReactNode
  // Shown while folded, such as "1 needs you".
  readonly attention?: string
  // The colour of `attention`: amber by default.
  readonly attentionTone?: SignalTone
  // With `onOpenChange` the line folds and unfolds `children`; without it, a click calls `onSelect`.
  readonly open?: boolean
  readonly onOpenChange?: (open: boolean) => void
  readonly onSelect?: () => void
  // Always shown under the line and its list, such as an `ErrorMessage`.
  readonly below?: ReactNode
  readonly children?: ReactNode
  readonly "data-testid"?: string
}

export interface LineSheetRowProps {
  readonly mark: ReactNode
  readonly muted?: boolean
  readonly title: string
  readonly meta?: ReactNode
  readonly onSelect: () => void
  readonly "data-testid"?: string
}

export interface StepsProps {
  readonly label: string
  readonly steps: ReadonlyArray<{ readonly label: string; readonly done: boolean }>
  readonly current: number
  readonly onSelect?: (index: number) => void
}

export interface ChoiceListProps {
  readonly label: string
  // Check boxes when true, radio buttons otherwise.
  readonly multiple?: boolean
  readonly options: ReadonlyArray<{
    readonly id: string
    readonly label: string
    readonly description?: string
  }>
  readonly selected: ReadonlyArray<string>
  readonly onSelectedChange: (selected: ReadonlyArray<string>) => void
  // Enter, or a single choice picked by click or number; receives the selection it confirms.
  readonly onSubmit: (selected: ReadonlyArray<string>) => void
  readonly onEscape?: () => void
  readonly onPrevious?: () => void
  readonly onNext?: () => void
  // A last option answered in the user's own words, selected under its `id`.
  readonly other?: {
    readonly id: string
    readonly label: string
    readonly placeholder: string
    readonly text: string
    readonly onTextChange: (text: string) => void
  }
  readonly disabled?: boolean
  readonly keyboardSource?: (target: EventTarget | null) => boolean
  /** Focuses the list on mount, unless a text field other than a keyboard source holds the focus. */
  readonly autoFocus?: boolean
}

export interface OptionListProps {
  readonly label: string
  readonly options: ReadonlyArray<{
    readonly id: string
    readonly label: string
    readonly hint?: string
  }>
  readonly value: string
  readonly onChange: (id: string) => void
  readonly onSubmit: (id: string) => void
  readonly onEscape?: () => void
  readonly submitOnClick?: boolean
  readonly disabled?: boolean
  readonly keyboardSource?: (target: EventTarget | null) => boolean
  /** Focuses the checked option on mount, unless a text field holds the focus. */
  readonly autoFocus?: boolean
}

export const ActionSheet = hostComponent((c) => c.ActionSheet)
export const LineSheet = hostComponent((c) => c.LineSheet)
export const LineSheetRow = hostComponent((c) => c.LineSheetRow)
export const KeyHints = hostComponent((c) => c.KeyHints)
export const OptionList = hostComponent((c) => c.OptionList)
export const ChoiceList = hostComponent((c) => c.ChoiceList)
export const Steps = hostComponent((c) => c.Steps)
