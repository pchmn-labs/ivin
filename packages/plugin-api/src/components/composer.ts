import type { ReactNode, Ref } from "react"
import type {
  HarnessRunOptions,
  ImageRef,
  RunOption,
  RunOptions,
  Session,
  UtcDateTime,
} from "../types.ts"
import type { Draft } from "../host-context.ts"
import type { StatusPill } from "../pr-status-pills.ts"
import { hostComponent } from "./define-component.ts"
import type { IconName, Tone } from "./marks.ts"

export interface MarkdownProps {
  readonly text: string
  // Links to files of this session's working folder open beside its chat.
  readonly sessionId?: string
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

// The composer's column: an alert, the sheets above the field, the field, then the status line.
export interface ComposerFrameProps {
  // The keybinding area of the whole frame, such as "composer".
  readonly area?: string
  // Draws the session's background tasks on the field's top edge, under `sheets`.
  readonly sessionId?: string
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

// A button on the composer's status line that opens a popup above it.
export interface StatusPopoverProps {
  // Names the button and the popup.
  readonly label: string
  readonly icon?: IconName
  // What the button shows.
  readonly text: ReactNode
  readonly tone?: "attention" | "danger"
  // Shown on hover while the popup is closed.
  readonly tooltip?: ReactNode
  // Mounted only while the popup is open.
  readonly children: ReactNode
  readonly "data-testid"?: string
}

export const Markdown = hostComponent((c) => c.Markdown)
export const MessageImages = hostComponent((c) => c.MessageImages)
export const MessageText = hostComponent((c) => c.MessageText)
export const RunOptionsMenu = hostComponent((c) => c.RunOptionsMenu)
export const MessageField = hostComponent((c) => c.MessageField)
export const ComposerFrame = hostComponent((c) => c.ComposerFrame)
export const StatusPopover = hostComponent((c) => c.StatusPopover)
