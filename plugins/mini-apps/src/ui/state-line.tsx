import { StatusDot, Stack, Text, type MiniApp, type MiniAppRun } from "@ivin/plugin-api/ui"
import { waitsForTrust } from "../rules/app-run.ts"
import { dotLabel, dotTone, editLine, stateLine } from "../rules/state-line.ts"

export function StateLine({ app, run }: { app: MiniApp; run: MiniAppRun | undefined }) {
  const failed = run?.state._tag === "failed"
  return (
    <Stack direction="row" gap={2} align="center">
      <StatusDot
        tone={dotTone(app, run)}
        ring={run?.sessionId != null}
        label={dotLabel(app, run)}
      />
      <Text size="xs" tone={failed ? "danger" : waitsForTrust(app) ? "attention" : "muted"}>
        {editLine(run) ?? stateLine(app, run)}
      </Text>
    </Stack>
  )
}
