import { createElement } from "react"
import type { ComponentType, PointerEvent, ReactElement, ReactNode, Ref } from "react"
import type {
  ChangeStatus,
  GitFileStatus,
  HarnessRunOptions,
  ImageRef,
  RunOption,
  RunOptions,
  Session,
  Tab as OpenTab,
  TextSearchFile,
  TextSearchLine,
  UtcDateTime,
} from "./types.ts"
import { useHost } from "./host-context.ts"
import type {
  ChangeKind,
  CommittedChangeListing,
  Draft,
  SessionLocationLabel,
} from "./host-context.ts"
import type { StatusPill } from "./pr-status-pills.ts"

export type IconName =
  | "archive"
  | "image"
  | "image-broken"
  | "trash"
  | "restore"
  | "plus"
  | "folder-open"
  | "send"
  | "square"
  | "stop"
  | "check"
  | "x"
  | "chevron-down"
  | "chevron-right"
  | "ellipsis"
  | "terminal"
  | "file"
  | "upload"
  | "pencil"
  | "circle-alert"
  | "triangle-alert"
  | "circle-info"
  | "circle-check"
  | "loader"
  | "copy"
  | "git-branch"
  | "git-pull-request"
  | "git-pull-request-draft"
  | "git-merge"
  | "git-pull-request-closed"
  | "issue-open"
  | "issue-not-planned"
  | "folder"
  | "worktree"
  | "brain"
  | "wrench"
  | "user"
  | "sparkles"
  | "arrow-down"
  | "arrow-up"
  | "arrow-left"
  | "arrow-right"
  | "arrows-left-right"
  | "arrows-down-up"
  | "enter"
  | "funnel"
  | "panel-left"
  | "new-session"
  | "search"
  | "stack"
  | "robot"
  | "arrows-out"
  | "tabs"
  | "split"
  | "panel-bottom"
  | "gear"
  | "brackets-curly"
  | "app-window"
  | "collapse-all"
  | "message"
  | "eye"
  | "lock"
  | "eye-slash"
  | "clock"
  | "diff"
  | "question"
  | "exclamation"
  | "undo"
  | "download"
  | "restart"
  | "external-link"
  | "pin"
  | "pin-fill"
  | "pin-slash"
  | "quote"
  | "globe"
  | "chats"
  | "palette"
  | "files"
  | "layout"
  | "hard-drives"
  | "puzzle-piece"
  | "shield-check"
  | "keyboard"
  | "github"
  | "dots-six-vertical"

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger"
export type ButtonSize = "sm" | "md"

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

export interface IconProps {
  readonly name: IconName
  readonly size?: 12 | 14 | 16 | 20
  readonly label?: string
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

export interface TextProps {
  readonly as?: "p" | "span" | "div" | "strong" | "label"
  readonly size?: "xs" | "sm" | "md" | "lg"
  readonly tone?: "default" | "muted" | "faint" | "danger" | "attention" | "accent"
  readonly weight?: "regular" | "medium" | "semibold"
  readonly mono?: boolean
  // Mono on the subtle ground in a hairline frame, as a command reads.
  readonly code?: boolean
  readonly italic?: boolean
  readonly preWrap?: boolean
  readonly truncate?: boolean
  readonly lines?: 1 | 2 | 3
  // Set while the call or work the text names is running.
  readonly shimmer?: boolean
  // Read by screen readers only, for what the screen already shows another way, such as by an icon.
  readonly visuallyHidden?: boolean
  readonly title?: string
  readonly role?: string
  readonly "data-testid"?: string
  readonly children?: ReactNode
}

export type ReorderPlacement = "before" | "after"

export interface DragReorderOptions {
  readonly axis: "x" | "y"
  // In the list's order.
  readonly keys: ReadonlyArray<string>
  readonly onMove: (key: string, target: string, placement: ReorderPlacement) => void
}

export interface ReorderItem {
  readonly ref: (element: HTMLElement | null) => () => void
  readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void
  readonly "data-reorder-item": ""
}

export interface StackProps {
  readonly direction?: "column" | "row"
  readonly gap?: 0 | 1 | 1.5 | 2 | 3 | 4 | 6 | 8
  readonly align?: "start" | "center" | "end" | "stretch" | "baseline"
  readonly justify?: "start" | "center" | "end" | "between"
  readonly wrap?: boolean
  readonly grow?: boolean
  // Horizontal padding, in grid steps: lines a row up with the rows of a Tree or a ListRow.
  readonly inset?: 1 | 2
  // Padding on every side, in grid steps: 2 lines content up with a ListRow's edge.
  readonly padding?: 2 | 3
  readonly as?: "div" | "span" | "ul" | "li" | "section" | "nav"
  readonly "aria-label"?: string
  readonly "data-testid"?: string
  // Makes the stack an item `useDragReorder` moves.
  readonly reorder?: ReorderItem
  readonly children?: ReactNode
}

export interface BlockProps {
  readonly tone?: "plain" | "subtle" | "accent" | "danger" | "bubble"
  readonly padding?: 2 | 3 | 4
  // An icon button at the block's end, centred; a bubble keeps the height of one line of text.
  readonly action?: ReactNode
  readonly role?: string
  readonly "data-testid"?: string
  readonly children?: ReactNode
}

export interface DisclosureProps {
  readonly summary: ReactNode | ((open: boolean) => ReactNode)
  readonly defaultOpen?: boolean
  // "section" heads a group of rows in a list, such as a sidebar section; "panel" heads a
  // sidebar panel, and its summary stays in view while the rows scroll.
  // "row" has no chevron: its summary brightens on hover and while open.
  readonly variant?: "default" | "section" | "panel" | "row"
  // An icon in the chevron's place, which turns into the chevron on hover, on focus and while open.
  readonly lead?: ReactNode
  // Controls at the heading's right end, before the chevron, shown on hover or focus.
  readonly actions?: ReactNode
  readonly "data-testid"?: string
  readonly children?: ReactNode
}

export interface CodeBlockProps {
  readonly text: string
  // Grows with its text instead of scrolling past a few lines.
  readonly unbounded?: boolean
  readonly "data-testid"?: string
}

export interface StatusMarkProps {
  readonly status: "working" | "waiting" | "idle" | "failed"
  readonly label: string
  readonly showLabel?: boolean
}

export interface SetupCheckProps {
  readonly name: string
  // A 16px icon or mark.
  readonly mark: ReactNode
  readonly state: "checking" | "ready" | "missing" | "failed"
  // What was found when ready, such as a path; what is wrong otherwise.
  readonly detail: string
  // The shell command that fixes a missing one.
  readonly fix?: string
  readonly onCheck: () => void
}

export interface MeterProps {
  readonly label: string
  // 0 to 100.
  readonly value: number
  readonly valueLabel: string
  readonly detail?: string
}

export interface MeterCardProps {
  readonly meters: ReadonlyArray<MeterProps>
  readonly children?: ReactNode
  readonly "data-testid"?: string
}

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
  readonly attention?: boolean
  readonly onSelect?: () => void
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

// The session's harness mark, with its status over it and as its accessible name.
export interface SessionMarkProps {
  readonly status: Session["status"]
  readonly harness: Session["harness"]
  // Draws "?" in place of "!" on a session waiting on the agent's questions.
  readonly waitingFor?: Session["waitingFor"]
  // Listed in a tooltip over the mark of a session in background.
  readonly tasks?: Session["backgroundTasks"]
  // Leads with the project's icon, the harness or the status in its corner.
  readonly projectPath?: Session["projectPath"]
  // An unseen idle session draws a green check in its corner, except while it is on screen in a focused window.
  readonly sessionId?: Session["id"]
  readonly unseen?: Session["unseen"]
}

// The harness's own mark, in its brand colour, named for screen readers.
export interface HarnessMarkProps {
  readonly harness: Session["harness"]
  readonly size?: 12 | 14 | 16
}

// "now", "5 min", "3 d"…, kept current while shown.
export interface RelativeTimeProps {
  readonly at: Session["lastActivityAt"]
}

// The project's icon: its creature or first letter in its hue, or the image the user chose.
export interface ProjectMarkProps {
  readonly name: string
  // Tells projects of one name apart; without it the first open project with this name shows.
  readonly path?: string
  readonly size?: 10 | 12 | 16 | 20
}

export interface MarkdownProps {
  readonly text: string
  // Links to files of this session's working folder open beside its chat.
  readonly sessionId?: string
}

// A file path that opens the file beside the session's chat, as a file link in an answer does: a
// path relative to the working folder, or absolute, with an optional line (`a.ts:42`).
export interface FilePathProps {
  readonly sessionId: string
  readonly path: string
}

export interface DiffLineData {
  readonly kind: "added" | "removed" | "context"
  readonly text: string
}

// One diff per edited string, drawn in order with a separator between them.
export type DiffHunks = ReadonlyArray<ReadonlyArray<DiffLineData>>

// A change's hunks, or a function the preview card calls when it opens, so a closed row builds no diff.
export type ChangeHunks = DiffHunks | (() => DiffHunks | Promise<DiffHunks>)

export interface DiffTextProps {
  readonly hunks: DiffHunks
}

export interface ChangeChipProps {
  readonly sessionId: string
  readonly path: string
  readonly added: number
  readonly removed: number
  readonly hunks: ChangeHunks
  // Shows "New file" in the card's head; null when it is not known.
  readonly created: boolean | null
}

export interface ChangedFilesProps {
  // Each file also feeds the preview card that opens over its row.
  readonly files: ReadonlyArray<Omit<ChangeChipProps, "sessionId">>
  readonly onOpen: (path: string) => void
  // Adds a "View all changes" button to the card's head.
  readonly onOpenAll?: () => void
}

export interface KeyHintsProps {
  readonly hints: ReadonlyArray<{ readonly key: string; readonly label: string }>
}

export interface ActionSheetProps {
  // `danger` is announced as an alert.
  readonly tone?: "attention" | "danger" | "neutral"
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

// The images of a user's message, as thumbnails that open the full-screen view.
export interface MessageImagesProps {
  readonly sessionId: string
  readonly images: ReadonlyArray<ImageRef>
}

// A user's message text, with each `[Image #N]` drawn as its image's marker and each pasted text as a marker and a tile.
export interface MessageTextProps {
  readonly sessionId: string
  readonly text: string
  readonly images: ReadonlyArray<ImageRef>
  // The transcript item that holds the text: its pasted texts then open without a copy of their text.
  readonly itemId?: string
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

// The files a search in files found, each a block of its matching lines that folds.
export interface TextSearchResultsProps {
  readonly files: ReadonlyArray<TextSearchFile>
  readonly folded: ReadonlySet<string>
  readonly onToggle: (path: string) => void
  readonly onOpen: (path: string, line: TextSearchLine) => void
  // The line opened last, which keeps the selected wash.
  readonly selected?: { readonly path: string; readonly line: number } | null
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

export interface CompletionItem {
  readonly id: string
  // What picking it puts after the trigger, followed by a space, unless `insert` says otherwise.
  readonly label: string
  readonly insert?: string
  // Picking it puts this in place of the trigger and the letters after it, followed by a space.
  readonly replacement?: string
  // Drawn with the file icon theme's icon for `label`, in place of the trigger.
  readonly fileIcon?: { readonly folder: boolean }
  // Picking it puts `insert` with no space after and leaves the sheet open, to go on typing.
  readonly keepOpen?: boolean
  // Positions of the label's characters to highlight.
  readonly match?: ReadonlyArray<number>
  // Faint mono text after the label, such as an argument hint.
  readonly detail?: string
  readonly tag?: string
  readonly description?: string
  // Drawn in a status tile before the trigger, such as the state of an issue.
  readonly icon?: { readonly name: IconName; readonly tone: Tone }
  // Muted text after the label on the same line, cut with an ellipsis.
  readonly title?: string
  // Faint text at the line's right end, with no border.
  readonly note?: string
  // Faint at the line's right end, as how long ago, such as "8 min".
  readonly updatedAt?: UtcDateTime
  // A second line: these pills, then the labels, which give way to "+N" when the line runs out of room.
  readonly pills?: ReadonlyArray<StatusPill>
  readonly labels?: ReadonlyArray<CompletionLabel>
}

export interface ForgeLabel {
  readonly name: string
  // A CSS colour, such as the forge's "#d73a4a", shown in the theme's tones; a grey pill without it.
  readonly color?: string
}

export interface CompletionLabel extends ForgeLabel {
  // Positions of the name's characters to highlight.
  readonly match?: ReadonlyArray<number>
}

// Completes the word at the caret that starts with `trigger`, in a sheet the field's keys drive.
export interface MessageFieldCompletion {
  readonly trigger: string
  // Only a word at the start of the draft opens it.
  readonly atStart?: boolean
  readonly title: string
  // The sheet stays closed for a word whose letters after the trigger this accepts.
  readonly closedFor?: (query: string) => boolean
  // The letters typed after the trigger give the items, in the order they show.
  readonly items: (query: string) => ReadonlyArray<CompletionItem>
  // Shown in place of the items, such as while they load or after they failed.
  readonly message?: ReactNode
  readonly empty: (query: string) => ReactNode
  // Under the items, such as a note that the list is cut.
  readonly footer?: ReactNode
  readonly onOpen?: () => void
  // Groups of toggles in the sheet's head, after its title; the user may turn on several in each.
  readonly filters?: ReadonlyArray<CompletionFilter>
}

export interface CompletionFilter {
  readonly label: string
  readonly options: ReadonlyArray<{ readonly id: string; readonly label: string }>
  readonly selected: ReadonlyArray<string>
  readonly onChange: (selected: ReadonlyArray<string>) => void
  // Shown after the option's label, for the letters typed after the trigger.
  readonly count?: (option: string, query: string) => string
  // One button with this text, opening a checklist under `label`, in place of a toggle per option.
  readonly menu?: string
}

export interface CompletionSourceProps {
  readonly sessionId: string
  readonly draftText: string
  // A folder of each git repository the session works in: one, or every project folder of a workspace it works across.
  readonly repositoryFolders: ReadonlyArray<string>
}

export type CompletionSource = (props: CompletionSourceProps) => MessageFieldCompletion | undefined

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

// The contributions of another slot, drawn inside this one.
export interface SlotComponentProps {
  readonly slot: string
  readonly props: object
  readonly tool?: string
  readonly only?: string
}

// `compact`: the branch alone, or the label when there is no branch, as a sidebar row shows it.
export interface SessionLocationProps {
  readonly location: SessionLocationLabel
  readonly compact?: boolean
}

// The session's location, with the working folder picker before its first message and the
// branch picker after.
export interface SessionLocationPickerProps {
  readonly session: Session
}

// The session's branch over the branch its committed changes compare with, which it lets the user
// pick for as long as the window stays open.
export interface CommittedBaseProps {
  readonly session: Session
  // A listing that failed still offers the picker, to compare with a branch that can be listed.
  readonly listing: Extract<
    CommittedChangeListing,
    { kind: "listed" | "no_origin" | "no_default_branch" | "no_merge_base" }
  >
  // In a working folder of several repositories, the one whose branch and base it shows.
  readonly repository?: { readonly name: string; readonly branch: string | null }
}

// Asks where a session whose working folder was deleted goes on.
export interface PickWorkingFolderProps {
  readonly session: Session
}

export interface RunOptionsMenuState {
  readonly open: boolean
  readonly start: RunOption
}

export interface HarnessChoice {
  readonly harness: Session["harness"]
  readonly installed: boolean
}

export interface RunOptionsMenuProps {
  readonly session: Session
  // The harnesses this server runs; the session's own can change until its first message.
  // Optional so a plugin written before them keeps rendering the menu, with no agent column.
  readonly harnesses?: ReadonlyArray<HarnessChoice>
  readonly onHarnessChange?: (harness: Session["harness"]) => void
  // True while switching agents before the session gets the new agent's run options.
  readonly switching?: boolean
  readonly offered: HarnessRunOptions | null
  // The options that last worked, when the agent failed after a change; marks what changed.
  readonly previous: RunOptions | null
  readonly state: RunOptionsMenuState
  readonly onStateChange: (state: RunOptionsMenuState) => void
  readonly onChange: (options: Partial<RunOptions>) => void
}

export interface MessageFieldHandle {
  readonly focus: () => void
  // Whether the focused field's caret is on its first or last line as drawn, wrapped lines counting.
  readonly caretOnLine: (line: "first" | "last") => boolean
  // Whether the target is inside this field's text.
  readonly holds: (target: EventTarget | null) => boolean
  // Opens the system file picker; the picked files join the draft as dropped ones do.
  readonly attachFiles: () => void
}

// The text of a message with its images: pasted or dropped images are checked against the
// session's harness and added to the draft; `footer` goes under the text, inside the frame.
export interface MessageFieldProps {
  readonly ref?: Ref<MessageFieldHandle>
  readonly sessionId: string
  readonly draft: Draft
  readonly onDraftChange: (update: (current: Draft) => Draft) => void
  // Why images were refused, or null once a later paste or removal clears it.
  readonly onRefusal: (message: string | null) => void
  readonly label: string
  readonly placeholder: string
  // Shown in place of the placeholder while the draft is empty; Tab or → puts it in the draft.
  readonly suggestion?: string | null
  readonly footer?: ReactNode
  // While true, two lights circle the field's border.
  readonly working?: boolean
  // With several, the first whose trigger starts the word at the caret opens.
  readonly completion?: MessageFieldCompletion | ReadonlyArray<MessageFieldCompletion>
}

// The file of the session's working folder, in an editor; `line` shows that line first.
export interface FileViewProps {
  readonly sessionId: string
  readonly path: string
  // The absolute path of the checkout or worktree the file is of; the working folder when absent.
  readonly folder?: string
  readonly line?: number
}

// The diff of a file of the session's working folder: its uncommitted changes, or what the
// commits of the session's branch changed in it. `onOpenFile` opens the file itself.
export interface DiffViewProps {
  readonly sessionId: string
  readonly path: string
  readonly kind: "working" | "committed"
  readonly onOpenFile: () => void
  // Offered when an uncommitted diff is empty and the commits changed the file.
  readonly onOpenCommitted?: () => void
}

// The diff of every file of a changes list one after the other, where the user comments on lines
// and sends the comments to the agent as a review. The host holds the comments, per session.
export interface AllChangesProps {
  readonly sessionId: string
  readonly kind: ChangeKind
  readonly paths: ReadonlyArray<string>
  readonly kinds: ReadonlyArray<{
    readonly value: ChangeKind
    readonly label: string
    readonly count: number
  }>
  readonly onKindChange: (kind: ChangeKind) => void
  // Shown when `paths` is empty.
  readonly empty?: string
  readonly onOpenFile: (path: string) => void
}

// A `window` view's columns, drawn as the window's sidebar card and main area; the sidebar's width is kept per view.
export interface WindowViewLayoutProps {
  readonly sidebar: ReactNode
  readonly children: ReactNode
  readonly sidebarLabel?: string
}

// A subagent task's whole run, drawn as the agent's turn and followed live; `preview` draws its last steps.
export interface TaskRunProps {
  readonly sessionId: string
  readonly taskId: string
  readonly preview?: boolean
}

// The composer's column: an alert, the sheets above the field, the field, then the status line.
export interface ComposerFrameProps {
  // The keybinding area of the whole frame, such as "composer".
  readonly area?: string
  readonly alert?: ReactNode
  // Sheets that sit on the field's top edge.
  readonly sheets?: ReactNode
  // The start of the status line.
  readonly location?: ReactNode
  // The end of the status line.
  readonly status?: ReactNode
  // Read by screen readers as the session's state changes.
  readonly announce?: string
  readonly children?: ReactNode
}

// A terminal's screen, filling its parent: its output, a find panel, and a row to start a new shell
// once the shell ended. What the user types and the screen's size go to the server.
export interface TerminalScreenProps {
  readonly sessionId: string
  readonly terminalId: string
  // Closes the view; offered by the "This terminal was closed." message when the terminal is gone.
  readonly onClose?: () => void
  // The command that opens the find panel; it runs while the focus is in the screen.
  readonly findCommand?: string
  readonly autoFocus?: boolean
}

export interface WebPageState {
  readonly url: string
  readonly title: string
  readonly canGoBack: boolean
  readonly canGoForward: boolean
  readonly loading: boolean
  // The page did not load; the component shows why, with a Retry, in its place.
  readonly failed: boolean
}

export interface WebPageHandle {
  // Loads an http or https address; any other is ignored.
  readonly navigate: (url: string) => void
  readonly back: () => void
  readonly forward: () => void
  readonly reload: () => void
  readonly stop: () => void
  // Moves the keyboard focus into the page.
  readonly focus: () => void
}

// A web page filling its parent, laid by the desktop app over the window. It runs with no access to
// ivin, in a storage apart from ivin's; a link it opens in a new tab loads in place.
export interface WebPageProps {
  // Loaded when the page is created; a later change loads the new address.
  readonly url: string
  // Keeps the page (its history, its scroll) when this component unmounts: a WebPage that mounts
  // with the same key shows it again, while a `useKeepWebPage(key)` holds it. Without, it goes with the component.
  readonly pageKey?: string
  // A project's path: the page uses that project's own storage (cookies, site data). Without it, the
  // storage every other page shares. Read when the page is created; a kept page keeps its storage.
  readonly project?: string | undefined
  // A bar above the page: back, forward, reload, the address the user can edit, and Open in default browser.
  readonly bar?: boolean
  readonly onStateChange?: (state: WebPageState) => void
  readonly ref?: Ref<WebPageHandle>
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

// An 18px icon on a neutral square, such as a pull request's state.
export interface StatusTileProps {
  readonly icon: IconName
  readonly tone: Tone
  // A plain dot on the square's bottom-right corner.
  readonly dot?: "accent" | "attention" | "danger"
  readonly label: string
}

// A tile in a grid that opens on a click, such as a mini-app: `footer` is a line under it, `actions` a menu in its corner.
// `attention` draws the dashed amber edge of "the user must answer"; `danger` a red one.
export interface CardProps {
  readonly tone?: "plain" | "attention" | "danger"
  readonly leading?: ReactNode
  readonly title: string
  // Cut after two lines.
  readonly description?: string
  readonly footer?: ReactNode
  readonly actions?: ReactNode
  readonly onSelect: () => void
  readonly "data-testid"?: string
}

// A labelled group of `Card`s, as many to a row as fit.
export interface CardGridProps {
  readonly label: string
  readonly children?: ReactNode
}

// A small dot that says a state; `busy` pulses, `attention` is the dashed amber outline, `ring` marks a variant such as edit mode.
export interface StatusDotProps {
  readonly tone: "accent" | "busy" | "danger" | "attention" | "muted"
  readonly ring?: boolean
  readonly label: string
}

// A letter on a hue of the project palette, for a thing with no icon of its own.
export interface LetterTileProps {
  readonly letter: string
  // Drawn in place of the letter, on the same tile.
  readonly icon?: IconName
  readonly hue: 0 | 1 | 2 | 3 | 4 | 5
  readonly size?: 16 | 20 | 32
}

// The body of a page view that is a list: padded, and scrolls on its own, as a page does not.
export interface PageBodyProps {
  // Puts what it holds in the middle of the page, at the width of a sheet.
  readonly centered?: boolean
  readonly children?: ReactNode
}

// A short status on a tinted pill, such as "2 failing · 5 passed".
export interface PillProps {
  readonly tone: Tone
  readonly icon?: IconName
  // A filled check or cross disc, or a spinner, before the text; in place of `icon`.
  readonly status?: "passed" | "failed" | "running"
  readonly children: ReactNode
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

// Opens the session's card after a hover on its child, on the right of a row or under a tab; one card per place moves between triggers.
export interface SessionCardTriggerProps {
  readonly session: Session
  readonly place: "row" | "tab"
  readonly children: ReactNode
}

export interface SelectProps {
  readonly label: string
  readonly value: string
  readonly onChange: (value: string) => void
  readonly options: ReadonlyArray<{ readonly value: string; readonly label: string }>
  readonly disabled?: boolean
}

// A row of a `settings.section`, drawn like the settings page's own.
export interface SettingRowProps {
  readonly title: string
  readonly description?: ReactNode
  readonly control: ReactNode
  // Under the row, such as an `ErrorMessage`.
  readonly below?: ReactNode
}

export interface SettingListProps {
  // Placeholder rows, announced with this label, replace the children.
  readonly loading?: string
  readonly children?: ReactNode
}

// A row of tabs over one panel, the shown tab's: `children`.
export interface TabsProps {
  readonly tabs: ReadonlyArray<{
    readonly value: string
    readonly label: string
    readonly icon?: IconName
    // After the label, or on an icon tab's corner, such as a count.
    readonly badge?: ReactNode
    // The command the tab shows, whose key its tooltip gives.
    readonly command?: string
  }>
  readonly value: string
  readonly onValueChange: (value: string) => void
  readonly "aria-label": string
  // Icon tabs show only their icon, and their label in a tooltip and as their name.
  readonly variant?: "text" | "icon"
  // In the tabs' row, before and after the tabs.
  readonly start?: ReactNode
  readonly end?: ReactNode
  readonly className?: string
  readonly "data-testid"?: string
  readonly children?: ReactNode
}

// The row of the tab bar's tabs: the arrow keys move between them.
export interface TabListProps {
  readonly "aria-label": string
  readonly className?: string
  readonly children: ReactNode
}

// A tab of the selected project, drawn as the tab bar draws it, with its menu, its card and its close button.
export interface TabProps {
  readonly tab: OpenTab
  readonly reorder?: ReorderItem
}

// The selected project's name, which opens the list of open projects. `actions` adds the project's actions to it.
export interface ProjectSelectProps {
  readonly actions?: boolean
}

// The open projects as a row of icons; `end` stays at its end while the projects scroll.
export interface ProjectStripProps {
  readonly end?: ReactNode
}

// The open projects as a column of icons; `end` sits at its foot.
export interface ProjectRailProps {
  readonly end?: ReactNode
}

// The picker of a project's icon, open beside `anchor` until `onClose`; nothing while `anchor` is null.
export interface ProjectIconPickerProps {
  readonly projectPath: string
  readonly anchor: HTMLElement | null
  readonly side?: "bottom" | "right"
  readonly onClose: () => void
}

// `compact` keeps it an icon; otherwise a downloaded update reads "Update".
export interface UpdateButtonProps {
  readonly compact?: boolean
}

// A resizable pair of panes; the size the user drags to is kept under `name`.
export interface SplitProps {
  // `row`: side by side, the first pane resized; `column`: stacked, the second pane resized.
  readonly direction: "row" | "column"
  readonly label: string
  readonly name: string
  readonly defaultSize: number
  readonly min: number
  readonly max: number
  readonly first: ReactNode
  readonly second: ReactNode
}

// Resizes its parent, which the handle sits on an edge of, through a CSS custom property of the parent.
export interface ResizeHandleProps {
  readonly label: string
  readonly edge: "right" | "left" | "top"
  readonly property: string
  readonly name: string
  readonly min: number
  readonly max: (element: HTMLElement) => number
}

// A button that shows and hides `children`.
export interface CollapsibleProps {
  readonly trigger: ReactNode
  readonly open?: boolean
  readonly defaultOpen?: boolean
  readonly onOpenChange?: (open: boolean) => void
  readonly children?: ReactNode
}

type NoProps = Record<string, never>

export interface HostComponents {
  readonly Button: ComponentType<ButtonProps>
  readonly IconButton: ComponentType<IconButtonProps>
  readonly Icon: ComponentType<IconProps>
  readonly Menu: ComponentType<MenuProps>
  readonly Dialog: ComponentType<DialogProps>
  readonly Tooltip: ComponentType<TooltipProps>
  readonly Text: ComponentType<TextProps>
  readonly Stack: ComponentType<StackProps>
  readonly Block: ComponentType<BlockProps>
  readonly Disclosure: ComponentType<DisclosureProps>
  readonly CodeBlock: ComponentType<CodeBlockProps>
  readonly StatusMark: ComponentType<StatusMarkProps>
  readonly SetupCheck: ComponentType<SetupCheckProps>
  readonly MeterCard: ComponentType<MeterCardProps>
  readonly Markdown: ComponentType<MarkdownProps>
  readonly FilePath: ComponentType<FilePathProps>
  readonly ChangeChip: ComponentType<ChangeChipProps>
  readonly DiffText: ComponentType<DiffTextProps>
  readonly ChangedFiles: ComponentType<ChangedFilesProps>
  readonly ActionSheet: ComponentType<ActionSheetProps>
  readonly KeyHints: ComponentType<KeyHintsProps>
  readonly OptionList: ComponentType<OptionListProps>
  readonly ChoiceList: ComponentType<ChoiceListProps>
  readonly Steps: ComponentType<StepsProps>
  readonly EmptyMessage: ComponentType<EmptyMessageProps>
  readonly ErrorMessage: ComponentType<ErrorMessageProps>
  readonly ListRow: ComponentType<ListRowProps>
  readonly ListSection: ComponentType<ListSectionProps>
  readonly SessionMark: ComponentType<SessionMarkProps>
  readonly HarnessMark: ComponentType<HarnessMarkProps>
  readonly RelativeTime: ComponentType<RelativeTimeProps>
  readonly ProjectMark: ComponentType<ProjectMarkProps>
  readonly MessageImages: ComponentType<MessageImagesProps>
  readonly MessageText: ComponentType<MessageTextProps>
  readonly Tree: ComponentType<TreeProps>
  readonly ChangeList: ComponentType<ChangeListProps>
  readonly SearchField: ComponentType<SearchFieldProps>
  readonly Switch: ComponentType<SwitchProps>
  readonly TextSearchResults: ComponentType<TextSearchResultsProps>
  readonly Chips: ComponentType<ChipsProps>
  readonly QuickPick: ComponentType<QuickPickProps>
  readonly TextField: ComponentType<TextFieldProps>
  readonly Slot: ComponentType<SlotComponentProps>
  readonly SessionLocation: ComponentType<SessionLocationProps>
  readonly SessionLocationPicker: ComponentType<SessionLocationPickerProps>
  readonly CommittedBase: ComponentType<CommittedBaseProps>
  readonly PickWorkingFolder: ComponentType<PickWorkingFolderProps>
  readonly RunOptionsMenu: ComponentType<RunOptionsMenuProps>
  readonly MessageField: ComponentType<MessageFieldProps>
  readonly ComposerFrame: ComponentType<ComposerFrameProps>
  readonly FileView: ComponentType<FileViewProps>
  readonly DiffView: ComponentType<DiffViewProps>
  readonly AllChanges: ComponentType<AllChangesProps>
  readonly TaskRun: ComponentType<TaskRunProps>
  readonly WindowViewLayout: ComponentType<WindowViewLayoutProps>
  readonly TerminalScreen: ComponentType<TerminalScreenProps>
  readonly WebPage: ComponentType<WebPageProps>
  readonly StatusTile: ComponentType<StatusTileProps>
  readonly Pill: ComponentType<PillProps>
  readonly Card: ComponentType<CardProps>
  readonly CardGrid: ComponentType<CardGridProps>
  readonly StatusDot: ComponentType<StatusDotProps>
  readonly LetterTile: ComponentType<LetterTileProps>
  readonly PageBody: ComponentType<PageBodyProps>
  readonly SessionCardTrigger: ComponentType<SessionCardTriggerProps>
  readonly ReferenceChip: ComponentType<ReferenceChipProps>
  readonly ReferenceSummary: ComponentType<ReferenceSummaryProps>
  readonly ReferenceLine: ComponentType<ReferenceLineProps>
  readonly Select: ComponentType<SelectProps>
  readonly SettingRow: ComponentType<SettingRowProps>
  readonly SettingList: ComponentType<SettingListProps>
  readonly Tabs: ComponentType<TabsProps>
  readonly TabList: ComponentType<TabListProps>
  readonly Tab: ComponentType<TabProps>
  readonly ProjectSelect: ComponentType<ProjectSelectProps>
  readonly ProjectStrip: ComponentType<ProjectStripProps>
  readonly ProjectRail: ComponentType<ProjectRailProps>
  readonly ProjectIconPicker: ComponentType<ProjectIconPickerProps>
  // The selected project's "…" button and its menu.
  readonly ProjectActionsMenu: ComponentType<NoProps>
  // The selected project's archived sessions, with a button back to its panels.
  readonly ArchivedSessions: ComponentType<NoProps>
  // Nothing while no update is available.
  readonly UpdateButton: ComponentType<UpdateButtonProps>
  readonly SettingsButton: ComponentType<NoProps>
  // Back and Forward through the sessions shown; nothing where the sidebar's top row holds them.
  readonly HistoryButtons: ComponentType<NoProps>
  readonly Split: ComponentType<SplitProps>
  readonly ResizeHandle: ComponentType<ResizeHandleProps>
  readonly Collapsible: ComponentType<CollapsibleProps>
}

const hostComponent =
  <P extends object>(pick: (components: HostComponents) => ComponentType<P>) =>
  (props: P) =>
    createElement(pick(useHost().components), props)

export const Button = hostComponent((c) => c.Button)
export const IconButton = hostComponent((c) => c.IconButton)
export const Icon = hostComponent((c) => c.Icon)
export const Menu = hostComponent((c) => c.Menu)
export const Dialog = hostComponent((c) => c.Dialog)
export const Tooltip = hostComponent((c) => c.Tooltip)
export const Text = hostComponent((c) => c.Text)
export const Stack = hostComponent((c) => c.Stack)
export const Block = hostComponent((c) => c.Block)
export const Disclosure = hostComponent((c) => c.Disclosure)
export const CodeBlock = hostComponent((c) => c.CodeBlock)
export const StatusMark = hostComponent((c) => c.StatusMark)
export const SetupCheck = hostComponent((c) => c.SetupCheck)
export const MeterCard = hostComponent((c) => c.MeterCard)
export const Markdown = hostComponent((c) => c.Markdown)
export const FilePath = hostComponent((c) => c.FilePath)
export const ChangeChip = hostComponent((c) => c.ChangeChip)
export const DiffText = hostComponent((c) => c.DiffText)
export const ChangedFiles = hostComponent((c) => c.ChangedFiles)
export const ActionSheet = hostComponent((c) => c.ActionSheet)
export const KeyHints = hostComponent((c) => c.KeyHints)
export const OptionList = hostComponent((c) => c.OptionList)
export const ChoiceList = hostComponent((c) => c.ChoiceList)
export const Steps = hostComponent((c) => c.Steps)
export const EmptyMessage = hostComponent((c) => c.EmptyMessage)
export const ErrorMessage = hostComponent((c) => c.ErrorMessage)
export const ListRow = hostComponent((c) => c.ListRow)
export const ChangeList = hostComponent((c) => c.ChangeList)
export const ListSection = hostComponent((c) => c.ListSection)
export const SessionMark = hostComponent((c) => c.SessionMark)
export const HarnessMark = hostComponent((c) => c.HarnessMark)
export const RelativeTime = hostComponent((c) => c.RelativeTime)
export const MessageImages = hostComponent((c) => c.MessageImages)
export const MessageText = hostComponent((c) => c.MessageText)
export const ProjectMark = hostComponent((c) => c.ProjectMark)
export const Tree = hostComponent((c) => c.Tree)
export const SearchField = hostComponent((c) => c.SearchField)
export const Switch = hostComponent((c) => c.Switch)
export const TextSearchResults = hostComponent((c) => c.TextSearchResults)
export const Chips = hostComponent((c) => c.Chips)
export const QuickPick = hostComponent((c) => c.QuickPick)
export const TextField = hostComponent((c) => c.TextField)
export const SessionLocation = hostComponent((c) => c.SessionLocation)
export const SessionLocationPicker = hostComponent((c) => c.SessionLocationPicker)
export const CommittedBase = hostComponent((c) => c.CommittedBase)
export const PickWorkingFolder = hostComponent((c) => c.PickWorkingFolder)
export const RunOptionsMenu = hostComponent((c) => c.RunOptionsMenu)
export const MessageField = hostComponent((c) => c.MessageField)
export const ComposerFrame = hostComponent((c) => c.ComposerFrame)
export const FileView = hostComponent((c) => c.FileView)
export const DiffView = hostComponent((c) => c.DiffView)
export const AllChanges = hostComponent((c) => c.AllChanges)
export const TaskRun = hostComponent((c) => c.TaskRun)
export const WindowViewLayout = hostComponent((c) => c.WindowViewLayout)
export const TerminalScreen = hostComponent((c) => c.TerminalScreen)
export const WebPage = hostComponent((c) => c.WebPage)
export const StatusTile = hostComponent((c) => c.StatusTile)
export const Pill = hostComponent((c) => c.Pill)
export const Card = hostComponent((c) => c.Card)
export const CardGrid = hostComponent((c) => c.CardGrid)
export const StatusDot = hostComponent((c) => c.StatusDot)
export const LetterTile = hostComponent((c) => c.LetterTile)
export const PageBody = hostComponent((c) => c.PageBody)
export const SessionCardTrigger = hostComponent((c) => c.SessionCardTrigger)
export const ReferenceChip = hostComponent((c) => c.ReferenceChip)
export const ReferenceSummary = hostComponent((c) => c.ReferenceSummary)
export const ReferenceLine = hostComponent((c) => c.ReferenceLine)
export const Select = hostComponent((c) => c.Select)
export const SettingRow = hostComponent((c) => c.SettingRow)
export const SettingList = hostComponent((c) => c.SettingList)
export const Tabs = hostComponent((c) => c.Tabs)
export const TabList = hostComponent((c) => c.TabList)
export const Tab = hostComponent((c) => c.Tab)
export const ProjectSelect = hostComponent((c) => c.ProjectSelect)
export const ProjectStrip = hostComponent((c) => c.ProjectStrip)
export const ProjectRail = hostComponent((c) => c.ProjectRail)
export const ProjectIconPicker = hostComponent((c) => c.ProjectIconPicker)
export const ProjectActionsMenu = hostComponent((c) => c.ProjectActionsMenu)
export const ArchivedSessions = hostComponent((c) => c.ArchivedSessions)
export const UpdateButton = hostComponent((c) => c.UpdateButton)
export const SettingsButton = hostComponent((c) => c.SettingsButton)
export const HistoryButtons = hostComponent((c) => c.HistoryButtons)
export const Split = hostComponent((c) => c.Split)
export const ResizeHandle = hostComponent((c) => c.ResizeHandle)
export const Collapsible = hostComponent((c) => c.Collapsible)
