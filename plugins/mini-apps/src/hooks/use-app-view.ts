import { useMiniAppRun, useMiniApps, type ViewParams } from "@ivin/plugin-api/ui"
import { appParamsOf } from "../rules/app-params.ts"
import { editRunFolder, waitsForTrust } from "../rules/app-run.ts"

// Holds the app's run while the calling component is mounted: the view's `useLive` calls it for every open tab.
export function useAppView(params: ViewParams) {
  const { appId, project, folder } = appParamsOf(params)
  const listing = useMiniApps(project === "" ? null : project)
  const app = listing?.apps.find((candidate) => candidate.id === appId)
  const runFolder = folder ?? (app === undefined ? undefined : editRunFolder(app))
  const { run: attached, failure } = useMiniAppRun(
    appId,
    runFolder,
    app !== undefined && !waitsForTrust(app),
    app === undefined
      ? undefined
      : JSON.stringify([app.hash, app.trust, app.permissionsChanged, app.runs]),
    project === "" ? undefined : project,
  )
  const run =
    attached ??
    app?.runs.find((candidate) => runFolder === undefined || candidate.folder === runFolder)
  return { app, run, failure, runFolder, appId, project, loaded: listing !== undefined }
}
