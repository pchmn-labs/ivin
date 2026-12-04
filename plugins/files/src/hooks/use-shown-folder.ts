import { useSyncExternalStore } from "react"
import type { Session } from "@ivin/plugin-api/ui"
import type { PluginState } from "../rules/plugin-state.ts"
import { shownFolderOf, withShownFolder } from "../rules/shown-folder.ts"

// The folder the session's Files tab shows, undefined for its working folder, and how to pick one.
export function useShownFolder(session: Session, state: PluginState) {
  const shown = useSyncExternalStore(
    (changed) => {
      state.onShownFolder.add(changed)
      return () => void state.onShownFolder.delete(changed)
    },
    () => state.shownFolders,
  )
  const show = (folder: string) => {
    state.shownFolders = withShownFolder(state.shownFolders, session, folder)
    state.onShownFolder.forEach((changed) => changed())
  }
  return { folder: shownFolderOf(shown, session), show }
}
