import type { ReactElement, ReactNode } from "react"
import type { GitFileStatus } from "../types.ts"
import { hostComponent } from "./define-component.ts"
import type { IconName } from "./marks.ts"

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger"
// "xs" is a round button for a row of text, with no background until hovered.
export type ButtonSize = "xs" | "sm" | "md"

export interface ButtonProps {
  readonly variant?: ButtonVariant
  readonly size?: ButtonSize
  readonly icon?: IconName
  readonly disabled?: boolean
  readonly type?: "button" | "submit"
  readonly onClick?: () => void
  readonly children?: ReactNode
  readonly "aria-label"?: string
  readonly "aria-pressed"?: boolean
  readonly "aria-expanded"?: boolean
  readonly "data-testid"?: string
}

export interface IconButtonProps {
  readonly icon: IconName
  readonly label: string
  readonly tooltip?: ReactNode
  readonly size?: ButtonSize
  readonly variant?: ButtonVariant
  readonly onClick?: () => void
  readonly disabled?: boolean
  readonly "aria-expanded"?: boolean
  readonly "aria-pressed"?: boolean
  readonly "data-testid"?: string
  // -1 leaves it out of the Tab order, for a control whose keys reach it another way.
  readonly tabIndex?: number
}

export type MenuItem =
  | {
      readonly label: string
      readonly onSelect: () => void
      readonly danger?: boolean
      readonly disabled?: boolean
      // Makes the items that have it one choice, with a check on the chosen one.
      readonly checked?: boolean
      readonly hint?: string
    }
  | { readonly heading: string }
  | "separator"

export interface MenuProps {
  readonly trigger: ReactElement
  readonly items: ReadonlyArray<MenuItem>
  readonly align?: "start" | "end"
  readonly onOpenChange?: (open: boolean) => void
}

export interface DialogProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly title: string
  readonly description?: string
  readonly children?: ReactNode
  readonly actions?: ReactNode
}

export interface TooltipProps {
  readonly content: ReactNode
  // A faint line above the content.
  readonly label?: string
  // Monospace and wrapped, for a command or a path.
  readonly mono?: boolean
  readonly children: ReactElement
  readonly side?: "top" | "right" | "bottom" | "left"
}

export interface ChipsProps {
  readonly label: string
  readonly options: ReadonlyArray<{
    readonly value: string
    readonly label: string
    readonly count: number
  }>
  readonly value: string
  readonly onChange: (value: string) => void
}

export interface SearchFieldToggle {
  readonly kind: "matchCase" | "wholeWord" | "regex"
  readonly pressed: boolean
  readonly onChange: (pressed: boolean) => void
}

export interface SearchFieldProps {
  readonly label: string
  readonly value: string
  readonly onChange: (value: string) => void
  readonly placeholder?: string
  readonly autoFocus?: boolean
  readonly onBlur?: () => void
  // Escape empties a field that holds text; this runs on Escape in an empty one.
  readonly onEscape?: () => void
  // `lg` heads a view, such as a search in files; the default sits above the list it filters.
  readonly size?: "sm" | "lg"
  // False for a field that narrows a search rather than holding it.
  readonly magnifier?: boolean
  // Buttons at the field's end that stay pressed.
  readonly toggles?: ReadonlyArray<SearchFieldToggle>
  // Why the text cannot be used, said under the field.
  readonly invalid?: string
}

export interface CheckboxProps {
  readonly label: string
  readonly checked: boolean
  readonly onChange: (checked: boolean) => void
}

export interface SwitchProps {
  readonly label: string
  readonly checked: boolean
  readonly onChange: (checked: boolean) => void
}

export interface QuickPickItem {
  readonly id: string
  readonly label: string
  // Positions of the label's characters to highlight.
  readonly match?: ReadonlyArray<number>
  // Faint mono text after the label, such as a folder.
  readonly detail?: string
  readonly status?: GitFileStatus
}

// A search field over a list of choices, centred in the window over a dimmed backdrop; ↑ ↓ move, Enter picks, Escape closes.
export interface QuickPickProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly label: string
  readonly placeholder: string
  readonly query: string
  readonly onQueryChange: (query: string) => void
  readonly items: ReadonlyArray<QuickPickItem>
  readonly onPick: (id: string) => void
  // What shows in place of the list: no match, loading or a failure.
  readonly message?: ReactNode
  // Faint text at the right of the footer, such as a count.
  readonly footer?: string
}

export interface TextFieldProps {
  readonly label: string
  readonly value: string
  readonly onChange: (value: string) => void
  readonly onSubmit?: () => void
  readonly onEscape?: () => void
  readonly onBlur?: () => void
  readonly autoFocus?: boolean
  readonly placeholder?: string
  readonly "data-testid"?: string
}

export interface SelectProps {
  readonly label: string
  readonly value: string
  readonly onChange: (value: string) => void
  readonly options: ReadonlyArray<{ readonly value: string; readonly label: string }>
  readonly disabled?: boolean
}

export const Button = hostComponent((c) => c.Button)
export const IconButton = hostComponent((c) => c.IconButton)
export const Menu = hostComponent((c) => c.Menu)
export const Dialog = hostComponent((c) => c.Dialog)
export const Tooltip = hostComponent((c) => c.Tooltip)
export const SearchField = hostComponent((c) => c.SearchField)
export const Switch = hostComponent((c) => c.Switch)
export const Checkbox = hostComponent((c) => c.Checkbox)
export const Chips = hostComponent((c) => c.Chips)
export const QuickPick = hostComponent((c) => c.QuickPick)
export const TextField = hostComponent((c) => c.TextField)
export const Select = hostComponent((c) => c.Select)
