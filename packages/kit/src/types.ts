import type { MouseEvent, ReactElement, ReactNode } from "react"
import type { IconName, IconProps } from "./icon/icon.tsx"

// The props match @ivin/plugin-api's, which the window's host map checks; the kit cannot import that package.

export type { IconName, IconProps }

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

export interface CodeBlockProps {
  readonly text: string
  // Grows with its text instead of scrolling past a few lines.
  readonly unbounded?: boolean
  readonly "data-testid"?: string
}

export interface ListRowProps {
  // Opens in the browser on a click, under a pointer cursor; `onSelect` is not called.
  readonly href?: string
  readonly leading?: ReactNode
  // Required unless `body` is given.
  readonly title?: ReactNode
  // In place of `leading`, `title` and `subtitle`: a block drawn as it is.
  readonly body?: ReactNode
  readonly subtitle?: ReactNode
  readonly meta?: ReactNode
  // At the end of the subtitle line, with `meta` at the end of the title line; before `meta` on a row with no subtitle.
  readonly subtitleMeta?: ReactNode
  readonly selected?: boolean
  // `true` is `attention`, in amber; `question` is blue.
  readonly attention?: boolean | "attention" | "question" | undefined
  readonly muted?: boolean
  readonly onSelect?: (event: MouseEvent) => void
  readonly actions?: ReactNode
  // Opens at the pointer on a right click on the row.
  readonly contextMenu?: ReadonlyArray<MenuItem>
  // Controls under the row, inside its frame and its hover.
  readonly below?: ReactNode
  // Shown on the row's right after a hover.
  readonly tooltip?: { readonly text: string; readonly label?: string; readonly mono?: boolean }
  readonly "aria-current"?: "page" | "true" | boolean
  readonly "data-testid"?: string
}

export interface ListSectionProps {
  readonly label: string
  readonly count?: number
  // Marks the label for items that wait on the user.
  readonly attention?: boolean
  // Read by screen readers only, for a group its surroundings already name.
  readonly hideLabel?: boolean
  // Placeholder rows replace the children.
  readonly loading?: boolean
  // Buttons at the end of the label's line, such as small `IconButton`s.
  readonly actions?: ReactNode
  readonly "data-testid"?: string
  readonly children?: ReactNode
}

export interface RelativeTimeProps {
  // A time in milliseconds since the epoch, a Date, or an Effect DateTime.
  readonly at: number | Date | { readonly epochMilliseconds: number }
}

export interface EmptyMessageProps {
  readonly "data-testid"?: string
  readonly children: ReactNode
}

export interface ErrorMessageProps {
  readonly message: string
  readonly onRetry?: () => void
  // Offered in place of Retry when the way out is another action.
  readonly action?: { readonly label: string; readonly onSelect: () => void }
  readonly "data-testid"?: string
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

export interface SwitchProps {
  readonly label: string
  readonly checked: boolean
  readonly onChange: (checked: boolean) => void
}

export type Tone =
  | "accent"
  | "danger"
  | "muted"
  | "faint"
  | "hue-0"
  | "hue-1"
  | "hue-2"
  | "hue-3"
  | "hue-4"
  | "hue-5"

export interface StatusDotProps {
  readonly tone: "accent" | "busy" | "danger" | "attention" | "muted"
  readonly ring?: boolean
  readonly label: string
}

export interface PillProps {
  readonly tone: Tone
  readonly icon?: IconName
  // A filled check or cross disc, or a spinner, before the text; in place of `icon`.
  readonly status?: "passed" | "failed" | "running"
  readonly children: ReactNode
}
