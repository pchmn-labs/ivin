import { StatusDot, useMiniApps, type ViewParams } from "@ivin/plugin-api/ui"
import { appParamsOf } from "../rules/app-params.ts"
import { shownRun } from "../rules/app-run.ts"
import { dotLabel, dotTone } from "../rules/state-line.ts"

// The icon of a mini-app's tab.
export function AppDot({ params }: { params: ViewParams }) {
  const { appId, project } = appParamsOf(params)
  const app = useMiniApps(project === "" ? null : project)?.apps.find((one) => one.id === appId)
  if (app === undefined) return <StatusDot tone="muted" label="Unknown" />
  const run = shownRun(app, project)
  return (
    <StatusDot tone={dotTone(app, run)} ring={run?.sessionId != null} label={dotLabel(app, run)} />
  )
}
