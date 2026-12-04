import {
  EmptyMessage,
  Stack,
  useSelectedSessionId,
  useSession,
  type Session,
} from "@ivin/plugin-api/ui"
import { useShownFolder } from "../hooks/use-shown-folder.ts"
import { treeKey, type PluginState } from "../rules/plugin-state.ts"
import { FOLDER_DELETED } from "../rules/messages.ts"
import { FolderRow } from "./folder-row.tsx"
import { FolderTreeView } from "./folder-tree-view.tsx"

export function FilesPanel({ state }: { state: PluginState }) {
  const sessionId = useSelectedSessionId()
  const session = useSession(sessionId ?? "")
  if (sessionId === null) {
    return (
      <EmptyMessage>
        No session on screen. Open one to see the files of its working folder.
      </EmptyMessage>
    )
  }
  if (session === undefined) return null
  return <SessionFiles session={session} state={state} />
}

function SessionFiles({ session, state }: { session: Session; state: PluginState }) {
  const { folder, show } = useShownFolder(session, state)
  if (session.workingFolderDeleted && folder === undefined) {
    return (
      <Stack direction="column" gap={2} grow>
        {/* FolderRow grows; straight in this column it would fill the panel's height. */}
        <Stack direction="row" align="center">
          <FolderRow session={session} folder={folder} onShow={show} />
        </Stack>
        <EmptyMessage>{FOLDER_DELETED}</EmptyMessage>
      </Stack>
    )
  }
  return (
    <FolderTreeView
      key={treeKey(session, folder)}
      session={session}
      folder={folder}
      onShow={show}
      state={state}
    />
  )
}
