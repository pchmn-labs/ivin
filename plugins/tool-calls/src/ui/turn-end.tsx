import { useCallback, useMemo, useRef, useState } from "react"
import {
  ChangedFiles,
  ErrorMessage,
  Stack,
  useOpenDiff,
  useOpenView,
  useReadToolCall,
  useSession,
} from "@ivin/plugin-api/ui"
import type { DiffHunks, SlotProps } from "@ivin/plugin-api/ui"
import { fileChangeHunksOf, fileChangeOf, turnChanges } from "../rules/file-changes.ts"
import { pathInFolder } from "../rules/path-in-folder.ts"
import { toolCallShortened } from "../rules/tool-call-shortened.ts"
import { wholeToolCall } from "../rules/whole-tool-call.ts"

export function TurnEnd({ sessionId, calls }: SlotProps["transcript.turnEnd"]) {
  const session = useSession(sessionId)
  const openDiff = useOpenDiff()
  const openView = useOpenView()
  const readToolCall = useReadToolCall()
  const readRef = useRef(readToolCall)
  readRef.current = readToolCall
  const [failure, setFailure] = useState<{ text: string; path: string } | null>(null)
  const files = useMemo(() => turnChanges(calls), [calls])
  const loadHunks = useCallback(
    (path: string): DiffHunks | Promise<DiffHunks> => {
      const matching = calls.filter((call) => fileChangeOf(call)?.path === path)
      const hunks: DiffHunks[number][] = []
      if (!matching.some(toolCallShortened)) {
        for (const call of matching) {
          const callHunks = fileChangeHunksOf(call)
          if (callHunks !== null) hunks.push(...callHunks)
        }
        return hunks
      }
      return (async () => {
        for (const call of matching) {
          const full = await wholeToolCall(
            (sessionId, itemId) => readRef.current(sessionId, itemId),
            sessionId,
            call,
          )
          const callHunks = fileChangeHunksOf(full)
          if (callHunks !== null) hunks.push(...callHunks)
        }
        return hunks
      })()
    },
    [calls, sessionId],
  )
  const changedFiles = useMemo(
    () => files.map((file) => ({ ...file, hunks: () => loadHunks(file.path) })),
    [files, loadHunks],
  )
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
            itemIds: calls
              .filter((call) => fileChangeOf(call)?.path === path)
              .map((call) => call.id),
          })
    if (failed !== undefined) setFailure({ text: failed.text, path })
  }
  return (
    <Stack gap={2}>
      <ChangedFiles
        files={changedFiles}
        onOpen={(path) => void open(path)}
        onOpenAll={() => void openView(sessionId, "changes/all", {})}
      />
      {failure !== null && (
        <ErrorMessage message={failure.text} onRetry={() => void open(failure.path)} />
      )}
    </Stack>
  )
}
