import { Button, DiffText, Stack, Text, useOpenView, useTranscriptItems } from "@ivin/plugin-api/ui"
import type { ToolCallItem, ViewProps } from "@ivin/plugin-api/ui"
import { turnChanges } from "../rules/file-changes.ts"

// The edits' tool calls, by item id: the diff is built from them rather than carried in the params.
export function OutsideDiffView({ sessionId, params }: ViewProps) {
  const openView = useOpenView()
  const { path, itemIds } = params
  const ids = Array.isArray(itemIds)
    ? itemIds.filter((id): id is string => typeof id === "string")
    : []
  const items = useTranscriptItems(sessionId, ids)
  if (typeof path !== "string" || items === undefined) return null
  const calls = items.filter((item): item is ToolCallItem => item.type === "tool_call")
  const hunks = turnChanges(calls).find((change) => change.path === path)?.hunks ?? []
  return (
    <Stack gap={3} padding={3} data-testid="outside-diff">
      <Stack direction="row" gap={2} align="center">
        <Stack grow>
          <Text size="sm" mono truncate>
            {path}
          </Text>
        </Stack>
        <Button
          variant="ghost"
          size="sm"
          icon="file"
          onClick={() => void openView(sessionId, "files/file", { path })}
        >
          Open file
        </Button>
      </Stack>
      <Text size="sm" tone="muted">
        This file is outside the session's working folder: the diff is the agent's edit, not git's.
      </Text>
      <DiffText hunks={hunks} />
    </Stack>
  )
}
