import type { MiniApp, MiniAppRun, MiniAppRunFailure } from "@ivin/plugin-api/ui"

export interface WindowState {
  // The mini-app's page, once it answers.
  readonly url: string | null
  readonly line: string
  readonly tone: "muted" | "danger"
  readonly busy: boolean
}

const waiting = (line: string): WindowState => ({ url: null, line, tone: "muted", busy: true })
const told = (line: string, tone: "muted" | "danger" = "muted"): WindowState => ({
  url: null,
  line,
  tone,
  busy: false,
})

export const windowStateOf = ({
  app,
  loaded,
  unlisted,
  run,
  failure,
}: {
  readonly app: MiniApp | undefined
  readonly loaded: boolean
  // The project's mini-apps could not be listed.
  readonly unlisted: boolean
  readonly run: MiniAppRun | undefined
  readonly failure: MiniAppRunFailure | undefined
}): WindowState => {
  if (unlisted) return told("ivin could not list this project's mini-apps.", "danger")
  if (!loaded) return waiting("Starting…")
  if (app === undefined || failure?.kind === "notFound")
    return told("This mini-app no longer exists.", "danger")
  if (app.trust !== "trusted") return told("Waiting for you to trust it, in ivin's window.")
  if (failure !== undefined) return told(failure.text, "danger")
  const state = run?.state
  if (state === undefined) return waiting("Starting…")
  switch (state._tag) {
    case "running":
      return { url: `http://127.0.0.1:${state.port}/`, line: "", tone: "muted", busy: false }
    case "installing":
      return waiting("Installing its dependencies…")
    case "starting":
      return waiting(state.restarts > 0 ? "It exited. Restarting…" : "Starting…")
    case "failed":
      return told(`${state.reason} Its output is in ivin, under Mini-apps.`, "danger")
    case "stopped":
      return told("Stopped. Start it again from ivin's Mini-apps page.")
  }
}
