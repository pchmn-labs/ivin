import type { MiniApp, MiniAppRun } from "@ivin/plugin-api/ui"

// The server's limit of restarts after exits.
export const RESTART_LIMIT = 3

// The edit-mode run when there is one, else the one acting in `project`, else the first.
// A `background` user mini-app's project run is one its `display` no longer gives, until it stops.
export const shownRun = (app: MiniApp, project?: string | null): MiniAppRun | undefined =>
  app.runs.find((run) => run.sessionId !== null) ??
  (app.scope === "user" && app.display === "background"
    ? app.runs.find((run) => run.projectPath === null)
    : app.runs.find((run) => run.projectPath !== null && run.projectPath === project)) ??
  app.runs[0]

// The folder of the edit-mode run, when there is one.
export const editRunFolder = (app: MiniApp): string | undefined =>
  app.runs.find((run) => run.sessionId !== null)?.folder

export const waitsForTrust = (app: MiniApp): boolean => app.trust !== "trusted"

export const isBusy = (run: MiniAppRun | undefined): boolean =>
  run?.state._tag === "installing" || run?.state._tag === "starting"

export const isUp = (run: MiniAppRun | undefined): boolean =>
  run?.state._tag === "running" || isBusy(run)

// The last two folders, as the hint of a session's working folder.
export const shortFolder = (path: string): string =>
  path.split("/").filter(Boolean).slice(-2).join("/")

export const displayWord = (display: MiniApp["display"]): string =>
  display === "background" ? "Background" : display === "window" ? "Window" : "Page"
