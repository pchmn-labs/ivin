import type { Session } from "@ivin/plugin-api/ui"
import type { EntryClipboard } from "./entry-actions.ts"
import type { FolderTree } from "./folder-tree.ts"
import type { ShownFolder } from "./shown-folder.ts"
import { EMPTY_SEARCH, type SearchForm } from "./text-search.ts"

export interface SessionView {
  readonly tree: FolderTree
  readonly filter: string
  // `search`: the search in files is shown in place of the tree.
  readonly mode: "tree" | "search"
  readonly search: SearchForm
}

export const NOTHING_OPEN: SessionView = {
  tree: { open: new Set(), folders: new Map() },
  filter: "",
  mode: "tree",
  search: EMPTY_SEARCH,
}

// Lives as long as the plugin is active.
export interface PluginState {
  // What each session had open, and its filter.
  readonly remembered: Map<string, SessionView>
  readonly collapseAll: Set<() => void>
  readonly openGoToFile: Set<() => void>
  readonly openSearch: Set<() => void>
  // Set by `files.searchText` for the tree it shows, which may mount after the command ran.
  searchRequested: boolean
  // What Cut or Copy took, for Paste in the same session.
  clipboard: EntryClipboard | null
  handledReveal: number
  // By session; `onShownFolder` runs after each change.
  shownFolders: ReadonlyMap<string, ShownFolder>
  readonly onShownFolder: Set<() => void>
}

// A session moved to another working folder, or showing another folder, starts a new tree.
export const treeKey = (session: Session, folder: string | undefined) =>
  `${session.id}\n${folder ?? session.workingFolder}`
