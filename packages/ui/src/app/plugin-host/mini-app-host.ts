import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { AsyncResult } from "effect/reactivity"
import type { UiHost } from "@ivin/plugin-api/ui"
import { useMiniAppRun } from "../../modules/mini-app/hooks/use-mini-app-run.ts"
import {
  closeMiniAppWindow,
  openMiniAppWindow,
} from "../../modules/mini-app/adapters/mini-app-windows.ts"
import { miniAppOutputOf } from "../../modules/mini-app/atoms/mini-app-output.ts"
import { restartMiniAppAtom } from "../../modules/mini-app/atoms/restart-mini-app.ts"
import { startMiniAppAtom } from "../../modules/mini-app/atoms/start-mini-app.ts"
import { startMiniAppEditAtom } from "../../modules/mini-app/atoms/start-mini-app-edit.ts"
import { stopMiniAppAtom } from "../../modules/mini-app/atoms/stop-mini-app.ts"
import { trustMiniAppAtom } from "../../modules/mini-app/atoms/trust-mini-app.ts"
import { trustProjectFullyAtom } from "../../modules/mini-app/atoms/trust-project-fully.ts"
import { miniAppsOf } from "../../modules/mini-app/atoms/watch-mini-apps.ts"
import {
  startMiniAppEditFailure,
  startMiniAppFailure,
  stopMiniAppFailure,
  trustMiniAppFailure,
  trustProjectFullyFailure,
} from "../../modules/mini-app/rules/failure-message.ts"
import { runKey } from "../../modules/mini-app/rules/run-key.ts"
import { failureOf } from "./shared.ts"

const useMiniApps: UiHost["useMiniApps"] = (projectPath) => {
  const result = useAtomValue(miniAppsOf(projectPath))
  return AsyncResult.isSuccess(result) ? result.value : undefined
}

const useMiniAppOutput: UiHost["useMiniAppOutput"] = (appId, folder, projectPath) => {
  const result = useAtomValue(miniAppOutputOf(runKey(appId, folder, projectPath)))
  return AsyncResult.isSuccess(result) ? result.value : ""
}

const useStartMiniApp: UiHost["useStartMiniApp"] = () => {
  const start = useAtomSet(startMiniAppAtom, { mode: "promiseExit" })
  return async (appId, folder, projectPath) =>
    failureOf(
      await start({
        appId,
        ...(folder !== undefined && { folder }),
        ...(projectPath !== undefined && { projectPath }),
      }),
      startMiniAppFailure,
    )
}

const useStopMiniApp: UiHost["useStopMiniApp"] = () => {
  const stop = useAtomSet(stopMiniAppAtom, { mode: "promiseExit" })
  return async (appId, folder, projectPath) =>
    failureOf(
      await stop({
        appId,
        ...(folder !== undefined && { folder }),
        ...(projectPath !== undefined && { projectPath }),
      }),
      stopMiniAppFailure,
    )
}

const useRestartMiniApp: UiHost["useRestartMiniApp"] = () => {
  const restart = useAtomSet(restartMiniAppAtom, { mode: "promiseExit" })
  return async (appId, folder, projectPath) =>
    failureOf(
      await restart({
        appId,
        ...(folder !== undefined && { folder }),
        ...(projectPath !== undefined && { projectPath }),
      }),
      startMiniAppFailure,
    )
}

const useTrustMiniApp: UiHost["useTrustMiniApp"] = () => {
  const trust = useAtomSet(trustMiniAppAtom, { mode: "promiseExit" })
  return async (appId, hash) => failureOf(await trust({ appId, hash }), trustMiniAppFailure)
}

const useTrustProjectFully: UiHost["useTrustProjectFully"] = () => {
  const trust = useAtomSet(trustProjectFullyAtom, { mode: "promiseExit" })
  return async (projectPath) => failureOf(await trust(projectPath), () => trustProjectFullyFailure)
}

const useStartMiniAppEdit: UiHost["useStartMiniAppEdit"] = () => {
  const startEdit = useAtomSet(startMiniAppEditAtom, { mode: "promiseExit" })
  return async (appId, sessionId) =>
    failureOf(await startEdit({ appId, sessionId }), startMiniAppEditFailure)
}

const useOpenMiniAppWindow: UiHost["useOpenMiniAppWindow"] = () => openMiniAppWindow

const useCloseMiniAppWindow: UiHost["useCloseMiniAppWindow"] = () => closeMiniAppWindow

export const miniAppHost = {
  useMiniApps,
  useMiniAppRun,
  useMiniAppOutput,
  useStartMiniApp,
  useStopMiniApp,
  useRestartMiniApp,
  useTrustMiniApp,
  useTrustProjectFully,
  useStartMiniAppEdit,
  useOpenMiniAppWindow,
  useCloseMiniAppWindow,
} satisfies Partial<UiHost>
