import type { Session } from "@ivin/plugin-api/ui"
import type { EntryClipboard } from "./entry-actions.ts"
import type { FolderTree } from "./folder-tree.ts"

export interface SessionView {
  readonly tree: FolderTree
  readonly filter: string
}

export const NOTHING_OPEN: SessionView = {
  tree: { open: new Set(), folders: new Map() },
  filter: "",
}

// Lives as long as the plugin is active.
export interface PluginState {
  // What each session had open, and its filter.
  readonly remembered: Map<string, SessionView>
  readonly collapseAll: Set<() => void>
  readonly openGoToFile: Set<() => void>
  // What Cut or Copy took, for Paste in the same session.
  clipboard: EntryClipboard | null
  // The last `useFolderToReveal` request a tree followed.
  handledReveal: number
}

// A session moved to another working folder starts a new tree.
export const treeKey = (session: Session) => `${session.id}\n${session.workingFolder}`
