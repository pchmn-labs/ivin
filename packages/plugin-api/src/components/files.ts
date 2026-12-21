import type { TextSearchFile, TextSearchLine } from "../types.ts"
import type { ChangeKind } from "../host-context.ts"
import { hostComponent } from "./define-component.ts"

// A file path drawn as a chip (icon, name, folder) that opens the file beside the session's chat: a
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

// The files a search in files found, each a block of its matching lines that folds.
export interface TextSearchResultsProps {
  readonly files: ReadonlyArray<TextSearchFile>
  readonly folded: ReadonlySet<string>
  readonly onToggle: (path: string) => void
  readonly onOpen: (path: string, line: TextSearchLine) => void
  // The line opened last, which keeps the selected wash.
  readonly selected?: { readonly path: string; readonly line: number } | null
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

export const FilePath = hostComponent((c) => c.FilePath)
export const ChangeChip = hostComponent((c) => c.ChangeChip)
export const DiffText = hostComponent((c) => c.DiffText)
export const ChangedFiles = hostComponent((c) => c.ChangedFiles)
export const TextSearchResults = hostComponent((c) => c.TextSearchResults)
export const FileView = hostComponent((c) => c.FileView)
export const DiffView = hostComponent((c) => c.DiffView)
export const AllChanges = hostComponent((c) => c.AllChanges)
