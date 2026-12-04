import { useEffect, useState } from "react"
import {
  QuickPick,
  useSelectedSessionId,
  useSession,
  type QuickPickProps,
  type Session,
} from "@ivin/plugin-api/ui"
import { useShownFolder } from "../hooks/use-shown-folder.ts"
import { FOLDER_DELETED } from "../rules/messages.ts"
import { treeKey, type PluginState } from "../rules/plugin-state.ts"
import { GoToFileList } from "./go-to-file-list.tsx"

type Common = Pick<QuickPickProps, "open" | "onOpenChange" | "label" | "query" | "onQueryChange">

export function GoToFile({
  open,
  onOpenChange,
  state,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  state: PluginState
}) {
  const [query, setQuery] = useState("")
  useEffect(() => {
    if (open) setQuery("")
  }, [open])
  const sessionId = useSelectedSessionId()
  const session = useSession(sessionId ?? "")
  const common: Common = {
    open,
    onOpenChange,
    label: "Go to file",
    query,
    onQueryChange: setQuery,
  }
  if (!open || session === undefined) {
    return (
      <Unavailable common={common} message="No session on screen. Open one to go to its files." />
    )
  }
  return <GoToFileIn session={session} state={state} common={common} />
}

// In the folder the session's Files tab shows.
function GoToFileIn({
  session,
  state,
  common,
}: {
  session: Session
  state: PluginState
  common: Common
}) {
  const { folder } = useShownFolder(session, state)
  if (session.workingFolderDeleted && folder === undefined)
    return <Unavailable common={common} message={FOLDER_DELETED} />
  return (
    <GoToFileList
      key={treeKey(session, folder)}
      session={session}
      folder={folder}
      query={common.query}
      onPicked={() => common.onOpenChange(false)}
    >
      {(props) => <QuickPick {...common} {...props} />}
    </GoToFileList>
  )
}

function Unavailable({ common, message }: { common: Common; message: string }) {
  return (
    <QuickPick
      {...common}
      placeholder="Go to a file"
      items={[]}
      onPick={() => undefined}
      message={message}
    />
  )
}
