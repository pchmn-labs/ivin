import type { ActionFailure } from "@ivin/plugin-api/ui"
import "../../../core/desktop-bridge.ts"
import { runKey } from "../rules/run-key.ts"

type Bridge = Window["ivin"]["miniAppWindows"]

// A browser tab or a test has no desktop app, or one that offers only part of the bridge.
export const miniAppWindowsBridge = (): Bridge | null =>
  ("ivin" in window ? (window.ivin as Partial<Window["ivin"]>).miniAppWindows : undefined) ?? null

export const openMiniAppWindow = (
  appId: string,
  project: string | null,
  folder?: string,
): ActionFailure | undefined => {
  const bridge = miniAppWindowsBridge()
  if (bridge === null)
    return { text: "Only the desktop app opens a mini-app in a window.", retryable: false }
  bridge.open({
    key: runKey(appId, folder, project ?? undefined),
    appId,
    folder: folder ?? null,
    project,
  })
  return undefined
}

export const closeMiniAppWindow = (appId: string, project: string | null, folder?: string): void =>
  miniAppWindowsBridge()?.close(runKey(appId, folder, project ?? undefined))
