import { Button, DiffText, Stack, Text, useOpenView } from "@ivin/plugin-api/ui"
import type { ViewProps } from "@ivin/plugin-api/ui"

export function OutsideDiffView({ sessionId, params }: ViewProps) {
  const openView = useOpenView()
  const { path, hunks } = params
  if (typeof path !== "string" || !Array.isArray(hunks)) return null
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
