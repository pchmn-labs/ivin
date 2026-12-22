import {
  Button,
  Card,
  CardGrid,
  EmptyMessage,
  ErrorMessage,
  IconButton,
  ListRow,
  ListSection,
  Menu,
  PageBody,
  Stack,
  Text,
  useMiniApps,
  useProjects,
  useRestartMiniApp,
  type ActionFailure,
  type MiniApp,
} from "@ivin/plugin-api/ui"
import { useState } from "react"
import { useAppMenu } from "../hooks/use-app-menu.ts"
import { useOpenApp } from "../hooks/use-open-app.ts"
import { displayWord, shortFolder, shownRun, waitsForTrust } from "../rules/app-run.ts"
import { groupApps } from "../rules/group-apps.ts"
import { AppIcon } from "./app-icon.tsx"
import { OutputPanel } from "./output-panel.tsx"
import { StateLine } from "./state-line.tsx"

export function MiniAppList() {
  const { selectedPath } = useProjects()
  const listing = useMiniApps(selectedPath)
  const openApp = useOpenApp()
  const restart = useRestartMiniApp()
  const [outputOf, setOutputOf] = useState<string | null>(null)
  const [failure, setFailure] = useState<ActionFailure | null>(null)
  const menuOf = useAppMenu(selectedPath, (problem) => setFailure(problem ?? null))
  if (listing === undefined)
    return (
      <PageBody>
        <EmptyMessage>Looking for mini-apps…</EmptyMessage>
      </PageBody>
    )
  const { apps, invalid } = listing
  const shown = apps.find((app) => app.id === outputOf)
  const open = (app: MiniApp, where?: "tab" | "window") =>
    openApp(app, selectedPath ?? "", where === undefined ? {} : { where })
  return (
    <Stack grow>
      <PageBody>
        {failure !== null && (
          <ErrorMessage
            message={failure.text}
            action={{ label: "Dismiss", onSelect: () => setFailure(null) }}
          />
        )}
        {apps.length === 0 && invalid.length === 0 && (
          <EmptyMessage>
            No mini-app yet. Run “ivin app create &lt;name&gt;” to make one in this project, or add
            --user to make it in ~/.ivin/apps.
          </EmptyMessage>
        )}
        {groupApps(apps).map((group) => (
          <CardGrid key={group.label} label={group.label}>
            {group.apps.map((app) => {
              const run = shownRun(app, selectedPath)
              const failed = run?.state._tag === "failed"
              return (
                <Card
                  key={app.id}
                  tone={waitsForTrust(app) ? "attention" : failed ? "danger" : "plain"}
                  leading={<AppIcon app={app} size={32} />}
                  title={app.name}
                  description={app.description}
                  onSelect={() => open(app)}
                  footer={
                    <>
                      <StateLine app={app} run={run} />
                      {failed ? (
                        <Button size="sm" variant="ghost" onClick={() => setOutputOf(app.id)}>
                          Output
                        </Button>
                      ) : (
                        <Text size="xs" tone="faint">
                          {displayWord(app.display)}
                        </Text>
                      )}
                    </>
                  }
                  actions={
                    <Menu
                      align="end"
                      trigger={
                        <IconButton icon="ellipsis" label={`${app.name} actions`} size="sm" />
                      }
                      items={menuOf(app, run, {
                        open: () => open(app),
                        openIn: (where) => open(app, where),
                        showOutput: () => setOutputOf(app.id),
                      })}
                    />
                  }
                />
              )
            })}
          </CardGrid>
        ))}
        {invalid.length > 0 && (
          <ListSection label="Not loaded" count={invalid.length}>
            {invalid.map((one) => (
              <li key={one.folder}>
                <ListRow title={shortFolder(one.folder)} subtitle={one.message} />
              </li>
            ))}
          </ListSection>
        )}
      </PageBody>
      {shown !== undefined && (
        <OutputPanel
          app={shown}
          run={shownRun(shown, selectedPath)}
          project={shownRun(shown, selectedPath)?.projectPath ?? undefined}
          onRestart={() => {
            const run = shownRun(shown, selectedPath)
            void restart(shown.id, run?.folder, run?.projectPath ?? undefined).then((f) =>
              setFailure(f ?? null),
            )
          }}
          onClose={() => setOutputOf(null)}
        />
      )}
    </Stack>
  )
}
