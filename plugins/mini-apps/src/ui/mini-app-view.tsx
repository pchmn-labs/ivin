import {
  Button,
  EmptyMessage,
  ErrorMessage,
  Icon,
  PageBody,
  Stack,
  Text,
  WebPage,
  useRestartMiniApp,
  useStartMiniApp,
  type ActionFailure,
  type OutsideSessionViewProps,
} from "@ivin/plugin-api/ui"
import { useState } from "react"
import { useAppView } from "../hooks/use-app-view.ts"
import { pageKeyOf } from "../rules/app-params.ts"
import { waitsForTrust } from "../rules/app-run.ts"
import { OutputText } from "./output-panel.tsx"
import { TrustSheet } from "./trust-sheet.tsx"

export function MiniAppView({ params }: OutsideSessionViewProps) {
  const { app, run, runFolder, appId, project, loaded } = useAppView(params)
  const restart = useRestartMiniApp()
  const start = useStartMiniApp()
  const [failure, setFailure] = useState<ActionFailure | null>(null)
  if (!loaded) return null
  if (app === undefined)
    return (
      <PageBody centered>
        <EmptyMessage>This mini-app no longer exists.</EmptyMessage>
      </PageBody>
    )
  if (waitsForTrust(app))
    return (
      <PageBody centered>
        <TrustSheet app={app} project={project} />
      </PageBody>
    )
  const state = run?.state
  if (state?._tag === "running")
    return <WebPage url={`http://127.0.0.1:${state.port}/`} pageKey={pageKeyOf(appId, runFolder)} />
  if (state?._tag === "failed")
    return (
      <PageBody>
        <ErrorMessage
          message={`It exited ${state.restarts} times in a row, so ivin stopped restarting it.`}
          onRetry={() =>
            void restart(app.id, run?.folder).then((problem) => setFailure(problem ?? null))
          }
        />
        {failure !== null && <ErrorMessage message={failure.text} />}
        <OutputText app={app} run={run} />
      </PageBody>
    )
  return (
    <PageBody centered>
      <Stack gap={3} align="center">
        <Stack direction="row" gap={2} align="center" justify="center">
          <Icon name="loader" size={16} />
          <Text size="sm" tone="muted" shimmer>
            {state?._tag === "installing"
              ? "Installing its dependencies…"
              : `Starting ${app.name}…`}
          </Text>
        </Stack>
        {run === undefined && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void start(app.id).then((problem) => setFailure(problem ?? null))}
          >
            Start
          </Button>
        )}
        {failure !== null && <ErrorMessage message={failure.text} />}
      </Stack>
    </PageBody>
  )
}
