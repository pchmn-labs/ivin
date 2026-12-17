import { useEffect, useMemo, useRef, useState } from "react"
import {
  Button,
  DiffText,
  ErrorMessage,
  Stack,
  Text,
  useOpenView,
  useReadToolCall,
  useTranscriptItems,
} from "@ivin/plugin-api/ui"
import type { DiffHunks, ToolCallItem, ViewProps } from "@ivin/plugin-api/ui"
import { fileChangeHunksOf, fileChangeOf } from "../rules/file-changes.ts"
import { toolCallShortened } from "../rules/tool-call-shortened.ts"
import { wholeToolCall } from "../rules/whole-tool-call.ts"

type DiffState =
  | { readonly kind: "loading" }
  | { readonly kind: "failed"; readonly message: string }
  | { readonly kind: "ready"; readonly hunks: DiffHunks }

// The edits' tool calls, by item id: the diff is built from them rather than carried in the params.
export function OutsideDiffView({ sessionId, params }: ViewProps) {
  const openView = useOpenView()
  const readToolCall = useReadToolCall()
  const readRef = useRef(readToolCall)
  readRef.current = readToolCall
  const { path, itemIds } = params
  const ids = Array.isArray(itemIds)
    ? itemIds.filter((id): id is string => typeof id === "string")
    : []
  const items = useTranscriptItems(sessionId, ids)
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<DiffState>({ kind: "loading" })
  const pathName = typeof path === "string" ? path : null
  const calls = useMemo(
    () =>
      pathName === null || items === undefined
        ? undefined
        : items.filter(
            (item): item is ToolCallItem =>
              item.type === "tool_call" && fileChangeOf(item)?.path === pathName,
          ),
    [items, pathName],
  )
  const needsFull = calls?.some(toolCallShortened) ?? false
  const immediate = useMemo(() => {
    if (calls === undefined || needsFull) return null
    const hunks: DiffHunks[number][] = []
    for (const call of calls) {
      const callHunks = fileChangeHunksOf(call)
      if (callHunks !== null) hunks.push(...callHunks)
    }
    return hunks
  }, [calls, needsFull])
  useEffect(() => {
    if (calls === undefined || !needsFull) return
    let live = true
    setState({ kind: "loading" })
    void (async () => {
      const hunks: DiffHunks[number][] = []
      for (const call of calls) {
        const full = await wholeToolCall(
          (id, itemId) => readRef.current(id, itemId),
          sessionId,
          call,
        )
        const callHunks = fileChangeHunksOf(full)
        if (callHunks !== null) hunks.push(...callHunks)
      }
      if (live) setState({ kind: "ready", hunks })
    })().catch((error: unknown) => {
      if (!live) return
      setState({
        kind: "failed",
        message:
          error instanceof Error && error.message !== ""
            ? error.message
            : "The diff could not be loaded. Retry.",
      })
    })
    return () => {
      live = false
    }
  }, [calls, needsFull, sessionId, attempt])
  const shown: DiffState =
    immediate !== null
      ? { kind: "ready", hunks: immediate }
      : needsFull
        ? state
        : { kind: "loading" }
  if (pathName === null) return null
  return (
    <Stack gap={3} padding={3} data-testid="outside-diff">
      <Stack direction="row" gap={2} align="center">
        <Stack grow>
          <Text size="sm" mono truncate>
            {pathName}
          </Text>
        </Stack>
        <Button
          variant="ghost"
          size="sm"
          icon="file"
          onClick={() => void openView(sessionId, "files/file", { path: pathName })}
        >
          Open file
        </Button>
      </Stack>
      <Text size="sm" tone="muted">
        This file is outside the session's working folder: the diff is the agent's edit, not git's.
      </Text>
      {shown.kind === "loading" ? (
        <Text size="sm" tone="muted">
          Loading diff…
        </Text>
      ) : shown.kind === "failed" ? (
        <ErrorMessage message={shown.message} onRetry={() => setAttempt((n) => n + 1)} />
      ) : (
        <DiffText hunks={shown.hunks} />
      )}
    </Stack>
  )
}
