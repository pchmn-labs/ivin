import type { MouseEvent, ReactNode } from "react"
import type { ChangeStatus, GitFileStatus, UtcDateTime } from "../types.ts"
import { hostComponent } from "./define-component.ts"
import type { ForgeLabel } from "./composer.ts"
import type { MenuItem } from "./controls.ts"
import type { IconName, SignalTone, Tone } from "./marks.ts"

export interface ListRowProps {
  // Opens in the browser on a click, under a pointer cursor; `onSelect` is not called.
  readonly href?: string
  readonly leading?: ReactNode
  // Required unless `body` is given.
  readonly title?: ReactNode
  // In place of `leading`, `title` and `subtitle`: a block drawn as it is, such as a `ReferenceSummary`.
  readonly body?: ReactNode
  readonly subtitle?: ReactNode
  readonly meta?: ReactNode
  // At the end of the subtitle line, with `meta` at the end of the title line; before `meta` on a row with no subtitle.
  readonly subtitleMeta?: ReactNode
  readonly selected?: boolean
  // `true` is `attention`.
  readonly attention?: boolean | SignalTone | undefined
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

// A labelled list of rows; its children are `li` elements.
export interface ListSectionProps {
  readonly label: string
  readonly count?: number
  // Marks the label for sessions that wait on the user.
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

export type TreeRowStatus = GitFileStatus | "ignored"

export interface TreeRow {
  readonly id: string
  readonly name: string
  readonly depth: number
  // Null for a row that holds nothing, such as a file.
  readonly expanded: boolean | null
  readonly status?: TreeRowStatus
  // The part of the name to highlight, as [start, end).
  readonly match?: readonly [number, number]
}

// A row whose name shows as a text field, to type a new name.
export interface TreeEdit {
  readonly id: string
  // The field's accessible name.
  readonly label: string
  readonly initial: string
  // The part of `initial` selected when the field opens; all of it when absent.
  readonly selection?: readonly [number, number]
  readonly invalid: boolean
  readonly onChange: (name: string) => void
  // Enter, or the field losing the focus.
  readonly onSubmit: (name: string, by: "enter" | "blur") => void
  // Escape.
  readonly onCancel: () => void
}

// A virtualised tree with VS Code's explorer keys and selection; it shows the rows given, so opening a row is the
// caller's: `onToggle` asks for it, and the rows given next include its children.
export interface TreeProps {
  readonly label: string
  readonly rows: ReadonlyArray<TreeRow>
  readonly onToggle: (id: string) => void
  // A click, Enter or Space on a row that holds nothing.
  readonly onOpen?: (id: string) => void
  // Selects this row and scrolls it into view each time it changes, once it is among the rows.
  readonly revealId?: string | null
  // The menu of a right click: on a selected row, `ids` are the selected rows; on another row, that
  // row alone, which gets selected; under the rows, none.
  readonly contextMenu?: (ids: ReadonlyArray<string>) => ReadonlyArray<MenuItem>
  readonly onSelectionChange?: (ids: ReadonlyArray<string>) => void
  readonly onFocusChange?: (focused: boolean) => void
  readonly edit?: TreeEdit | null
  // Under the rows, past a hairline, such as why an action on them failed.
  readonly footer?: ReactNode
  readonly "data-testid"?: string
}

export interface ChangeListItem {
  readonly id: string
  readonly name: string
  // The folder that holds it, "" at the top of the working folder.
  readonly folder: string
  readonly status: ChangeStatus
  readonly added: number | null
  readonly deleted: number | null
  // Shown under the row while a hover widens it, such as where a renamed file comes from.
  readonly title?: string
  // Shown under the row, such as why its changes could not be discarded.
  readonly error?: ChangeListError
}

// `detail` is a tool's output, shown in mono under the text.
export interface ChangeListError {
  readonly text: string
  readonly detail: string | null
}

// A heading that folds its rows, with their count.
export interface ChangeGroup {
  readonly id: string
  readonly heading: string
  // Shown after the heading in mono, such as the repository the rows belong to.
  readonly headingDetail?: string
  // The rows' accessible name.
  readonly label: string
  // Shown on hover over the heading.
  readonly title?: string
  readonly items: ReadonlyArray<ChangeListItem>
  // The row's Discard button, shown on hover, focus or selection.
  readonly onDiscard?: (id: string) => void
  // The command that discards the focused row, whose key the row and the button's tooltip show.
  readonly discardCommand?: string
  // Buttons on the heading, before Discard all, such as small `IconButton`s.
  readonly actions?: ReactNode
  // The heading's button, always shown.
  readonly discardAll?: {
    readonly label: string
    readonly onDiscard: () => void
    // Its key shows on the heading and in the button's tooltip.
    readonly command?: string
  }
  // Shown under the heading, such as why discarding them all failed.
  readonly error?: ChangeListError
  // Shown above the rows while the group is unfolded.
  readonly header?: ReactNode
  // Shown in place of the rows when there are none.
  readonly empty?: string
}

export interface ChangeListRow {
  readonly groupId: string
  readonly id: string
}

// One tab stop over every group: Up, Down, Home and End move through headings and rows, Left and
// Right fold a heading, Left on a row goes to its heading, Enter or a click opens a row.
export interface ChangeListProps {
  readonly label: string
  readonly groups: ReadonlyArray<ChangeGroup>
  readonly selected: ChangeListRow | null
  readonly onOpen: (row: ChangeListRow) => void
  // The keybinding area of the list, for the plugin's commands on the focused row.
  readonly area?: string
  // The focused row, null on a heading or when the focus leaves the list.
  readonly onFocusRow?: (row: ChangeListRow | null) => void
}

// A reference written in a message, such as an issue's number, drawn as a chip that opens `href` and shows `card` after a hover.
export interface ReferenceChipProps {
  readonly icon: IconName
  readonly tone: Tone
  readonly label: string
  readonly href: string
  readonly card: ReferenceCard
}

// A one-line link to an issue or pull request, for a list of them inside a row: the state's icon, a label such as "Closes #7", and the title.
export interface ReferenceLineProps {
  readonly icon: IconName
  readonly tone: Tone
  readonly href: string
  readonly label: string
  readonly title: string
  // Said by the icon, such as "Open".
  readonly state: string
}

export interface ReferenceCard {
  // Where the reference lives, such as "acme/widgets · #45".
  readonly source: string
  // Said by the chip's icon in the card, such as "Open" or "Merged".
  readonly state: string
  readonly title: string
  // Plain text, cut at three lines.
  readonly excerpt?: string
  readonly author?: string
  readonly updatedAt?: UtcDateTime
  readonly labels?: ReadonlyArray<ForgeLabel>
}

// What a reference card shows, as a block of its own, such as a pull request's row in the session card.
export interface ReferenceSummaryProps {
  readonly icon: IconName
  readonly tone: Tone
  readonly card: ReferenceCard
  // Rows closer together, for a list of them, with the time at the end of the first line.
  readonly compact?: boolean
  // Pills after the card's rows.
  readonly children?: ReactNode
}

export const ListRow = hostComponent((c) => c.ListRow)
export const ChangeList = hostComponent((c) => c.ChangeList)
export const ListSection = hostComponent((c) => c.ListSection)
export const Tree = hostComponent((c) => c.Tree)
export const ReferenceChip = hostComponent((c) => c.ReferenceChip)
export const ReferenceSummary = hostComponent((c) => c.ReferenceSummary)
export const ReferenceLine = hostComponent((c) => c.ReferenceLine)
