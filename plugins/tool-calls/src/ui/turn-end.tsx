import { useMemo, useState } from "react"
import {
  ChangedFiles,
  ErrorMessage,
  Stack,
  useOpenDiff,
  useOpenView,
  useSession,
} from "@ivin/plugin-api/ui"
import type { SlotProps } from "@ivin/plugin-api/ui"
import { turnChanges } from "../rules/file-changes.ts"
import { pathInFolder } from "../rules/path-in-folder.ts"

export function TurnEnd({ sessionId, calls }: SlotProps["transcript.turnEnd"]) {
  const session = useSession(sessionId)
  const openDiff = useOpenDiff()
  const openView = useOpenView()
  const [failure, setFailure] = useState<{ text: string; path: string } | null>(null)
  const files = useMemo(() => turnChanges(calls), [calls])
  if (files.length === 0) return null
  const open = async (path: string) => {
    const relative = session === undefined ? null : pathInFolder(path, session.workingFolder)
    setFailure(null)
    const failed = await openDiff(sessionId, relative ?? path, "working")
    if (failed !== undefined) setFailure({ text: failed.text, path })
  }
  return (
    <Stack gap={2}>
      <ChangedFiles
        files={files}
        onOpen={(path) => void open(path)}
        onOpenAll={() => void openView(sessionId, "changes/all", {})}
      />
      {failure !== null && (
        <ErrorMessage message={failure.text} onRetry={() => void open(failure.path)} />
      )}
    </Stack>
  )
}
