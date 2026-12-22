import {
  useRestartMiniApp,
  useSessions,
  useStartMiniApp,
  useStartMiniAppEdit,
  useStopMiniApp,
  type ActionFailure,
  type MenuItem,
  type MiniApp,
  type MiniAppRun,
} from "@ivin/plugin-api/ui"
import { isUp, shortFolder, waitsForTrust } from "../rules/app-run.ts"

// The menu of a mini-app's card; a failed call goes to `onFailure`, which shows it on the page.
export function useAppMenu(
  project: string | null,
  onFailure: (failure: ActionFailure | undefined) => void,
) {
  const start = useStartMiniApp()
  const stop = useStopMiniApp()
  const restart = useRestartMiniApp()
  const startEdit = useStartMiniAppEdit()
  const where = project ?? undefined
  const sessions = useSessions().filter(
    (session) => session.projectPath === project && session.archivedAt === null,
  )
  return (
    app: MiniApp,
    run: MiniAppRun | undefined,
    actions: {
      readonly open: () => void
      readonly openIn: (where: "tab" | "window") => void
      readonly showOutput: () => void
    },
  ): ReadonlyArray<MenuItem> => {
    const waiting = waitsForTrust(app)
    const report = (call: Promise<ActionFailure | undefined>) => void call.then(onFailure)
    const leaveEdit = async () =>
      (await stop(app.id, run?.folder, where)) ?? (await start(app.id, undefined, where))
    return [
      { label: "Open", onSelect: actions.open },
      app.display === "window"
        ? { label: "Open in a tab", onSelect: () => actions.openIn("tab") }
        : { label: "Open in a window", onSelect: () => actions.openIn("window") },
      "separator",
      isUp(run)
        ? { label: "Stop", onSelect: () => report(stop(app.id, run?.folder, where)) }
        : {
            label: "Start",
            disabled: waiting,
            onSelect: () => report(start(app.id, undefined, where)),
          },
      {
        label: "Restart",
        disabled: run === undefined,
        onSelect: () => report(restart(app.id, run?.folder, where)),
      },
      { label: "Show output", onSelect: actions.showOutput },
      ...(app.scope === "project" && app.hasEdit && !waiting
        ? [
            "separator" as const,
            { heading: "Edit mode from a session's folder" },
            ...sessions.map((session) => ({
              label: session.title,
              hint: shortFolder(session.workingFolder),
              checked: run?.sessionId === session.id,
              onSelect: () => report(startEdit(app.id, session.id)),
            })),
            ...(run?.sessionId == null
              ? []
              : [
                  "separator" as const,
                  { label: "Leave edit mode", onSelect: () => report(leaveEdit()) },
                ]),
          ]
        : []),
    ]
  }
}
