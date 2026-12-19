import {
  Block,
  CodeBlock,
  EmptyMessage,
  IconButton,
  Stack,
  Text,
  useMiniAppOutput,
  type MiniApp,
  type MiniAppRun,
} from "@ivin/plugin-api/ui"
import { AppIcon } from "./app-icon.tsx"
import { StateLine } from "./state-line.tsx"

export function OutputText({
  app,
  run,
  project,
}: {
  app: MiniApp
  run: MiniAppRun | undefined
  project: string | undefined
}) {
  // The run's own project names it: by the tab's, the server could pick a run its `display` no longer gives.
  const output = useMiniAppOutput(
    app.id,
    run?.folder,
    run === undefined ? project : (run.projectPath ?? undefined),
  )
  return output === "" ? <EmptyMessage>No output yet.</EmptyMessage> : <CodeBlock text={output} />
}

export function OutputPanel({
  app,
  run,
  project,
  onRestart,
  onClose,
}: {
  app: MiniApp
  run: MiniAppRun | undefined
  project: string | undefined
  onRestart: () => void
  onClose: () => void
}) {
  return (
    <Block tone="plain" padding={3}>
      <Stack gap={2}>
        <Stack direction="row" gap={2} align="center" justify="between">
          <Stack direction="row" gap={2} align="center">
            <AppIcon app={app} size={16} />
            <Text size="sm" weight="medium">
              {app.name}
            </Text>
            <StateLine app={app} run={run} />
          </Stack>
          <Stack direction="row" gap={1} align="center">
            {run !== undefined && (
              <IconButton icon="restart" label="Restart" size="sm" onClick={onRestart} />
            )}
            <IconButton icon="x" label="Close output" size="sm" onClick={onClose} />
          </Stack>
        </Stack>
        <OutputText app={app} run={run} project={project} />
      </Stack>
    </Block>
  )
}
