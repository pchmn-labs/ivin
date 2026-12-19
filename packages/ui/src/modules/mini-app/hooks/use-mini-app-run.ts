import { useAtomRefresh, useAtomValue } from "@effect/atom-react"
import type { MiniAppRunView } from "@ivin/plugin-api/ui"
import { Cause } from "effect"
import { AsyncResult } from "effect/reactivity"
import { useEffect, useEffectEvent, useMemo } from "react"
import { attachedRunOf } from "../atoms/attach-mini-app.ts"
import { miniAppsOf } from "../atoms/watch-mini-apps.ts"
import { attachMiniAppFailure } from "../rules/failure-message.ts"
import { attachKey, runKey } from "../rules/run-key.ts"

// Holds the run while mounted and `enabled`; a refused attach is tried again whenever `retryOn` changes.
export function useMiniAppRun(
  appId: string,
  folder?: string,
  enabled = true,
  retryOn?: string,
  projectPath?: string,
): MiniAppRunView {
  const listing = useAtomValue(miniAppsOf(projectPath ?? null))
  const display = AsyncResult.isSuccess(listing)
    ? listing.value.apps.find((app) => app.id === appId)?.display
    : undefined
  const attached = attachedRunOf(
    enabled ? attachKey(runKey(appId, folder, projectPath), display) : "",
  )
  const result = useAtomValue(attached)
  const retry = useAtomRefresh(attached)
  const retryIfFailed = useEffectEvent(() => {
    if (AsyncResult.isFailure(result)) retry()
  })
  useEffect(() => retryIfFailed(), [retryOn])
  return useMemo(
    () => ({
      run: enabled && AsyncResult.isSuccess(result) ? result.value : undefined,
      failure:
        enabled && AsyncResult.isFailure(result)
          ? attachMiniAppFailure(Cause.squash(result.cause))
          : undefined,
    }),
    [enabled, result],
  )
}
