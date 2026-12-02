import { useMemo, useState } from "react"
import {
  ChangedFiles,
  ErrorMessage,
  Stack,
  useOpenDiff,
  useOpenView,
  useSession,
} from "@ivin/plugin-api/ui"
import type { Json, SlotProps } from "@ivin/plugin-api/ui"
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
    const outside =
      session !== undefined && relative === null
        ? files.find((file) => file.path === path)
        : undefined
    const failed =
      outside === undefined
        ? await openDiff(sessionId, relative ?? path, "working")
        : await openView(sessionId, "tool-calls/outside-diff", {
            path,
            hunks: outside.hunks as unknown as Json,
          })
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
