import type { MiniApp, MiniAppRun } from "@ivin/plugin-api/ui"
import { RESTART_LIMIT, shortFolder, waitsForTrust } from "./app-run.ts"

export type DotTone = "accent" | "busy" | "danger" | "attention" | "muted"

export const stateLine = (app: MiniApp, run: MiniAppRun | undefined): string => {
  if (waitsForTrust(app))
    return app.trust === "changed" ? "Changed since you trusted it" : "Not trusted yet"
  if (run === undefined) return "Stopped"
  const { state } = run
  if (state._tag === "stopped") return "Stopped"
  if (state._tag === "failed") return `Failed after ${state.restarts} restarts`
  if (state._tag === "installing") return "Installing"
  if (state._tag === "starting")
    return state.restarts > 0 && state.restarts <= RESTART_LIMIT
      ? `Restarting, ${state.restarts} of ${RESTART_LIMIT}`
      : state.restarts > 0
        ? "Restarting"
        : "Starting"
  return run.sessionId === null ? `Running on :${state.port}` : `Editing on :${state.port}`
}

// Said in place of the state line on a card whose run comes from a session's folder.
export const editLine = (run: MiniAppRun | undefined): string | null =>
  run === undefined || run.sessionId === null ? null : `Edit mode from ${shortFolder(run.folder)}`

export const dotTone = (app: MiniApp, run: MiniAppRun | undefined): DotTone => {
  if (waitsForTrust(app)) return "attention"
  if (run === undefined) return "muted"
  switch (run.state._tag) {
    case "failed":
      return "danger"
    case "running":
      return "accent"
    case "stopped":
      return "muted"
    default:
      return "busy"
  }
}

export const dotLabel = (app: MiniApp, run: MiniAppRun | undefined): string =>
  waitsForTrust(app) ? "Waiting for trust" : run === undefined ? "Stopped" : run.state._tag
