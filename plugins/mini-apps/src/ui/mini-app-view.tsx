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
  useStartMiniAppEdit,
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
  const { app, run, failure: attachFailure, runFolder, appId, project, loaded } = useAppView(params)
  const restart = useRestartMiniApp()
  const startEdit = useStartMiniAppEdit()
  const start = useStartMiniApp()
  const [failure, setFailure] = useState<ActionFailure | null>(null)
  const where = project === "" ? undefined : project
  if (!loaded) return null
  if (app === undefined || attachFailure?.kind === "notFound")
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
  if (attachFailure !== undefined)
    return (
      <PageBody centered>
        <ErrorMessage message={attachFailure.text} />
      </PageBody>
    )
  const state = run?.state
  if (state?._tag === "running")
    return (
      <WebPage
        url={`http://127.0.0.1:${state.port}/`}
        pageKey={pageKeyOf(appId, runFolder, project)}
      />
    )
  if (state?._tag === "failed")
    return (
      <PageBody>
        <ErrorMessage
          message={state.reason}
          {...(run?.sessionId != null
            ? {
                action: {
                  label: "Start edit mode again",
                  onSelect: () =>
                    void startEdit(app.id, run.sessionId as string).then((problem) =>
                      setFailure(problem ?? null),
                    ),
                },
              }
            : {
                onRetry: () =>
                  void restart(app.id, run?.folder, where).then((problem) =>
                    setFailure(problem ?? null),
                  ),
              })}
        />
        {failure !== null && <ErrorMessage message={failure.text} />}
        <OutputText app={app} run={run} project={where} />
      </PageBody>
    )
  if (state?._tag === "stopped")
    return (
      <PageBody centered>
        <Stack gap={3} align="center">
          <Button
            variant="primary"
            onClick={() =>
              void start(app.id, runFolder, where).then((problem) => setFailure(problem ?? null))
            }
          >
            Start {app.name}
          </Button>
          {failure !== null && <ErrorMessage message={failure.text} />}
        </Stack>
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
            onClick={() =>
              void start(app.id, undefined, where).then((problem) => setFailure(problem ?? null))
            }
          >
            Start
          </Button>
        )}
        {failure !== null && <ErrorMessage message={failure.text} />}
      </Stack>
    </PageBody>
  )
}
