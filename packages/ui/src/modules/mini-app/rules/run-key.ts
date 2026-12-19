import type { MiniApp } from "@ivin/contracts/mini-app"

// One key for a run: the mini-app, its folder and the project it acts in.
export const runKey = (appId: string, folder: string | undefined, projectPath?: string): string =>
  `${appId}\0${folder ?? ""}\0${projectPath ?? ""}`

export const runOfKey = (
  key: string,
): { readonly appId: string; readonly folder?: string; readonly projectPath?: string } => {
  const [appId = "", folder = "", projectPath = ""] = key.split("\0")
  return {
    appId,
    ...(folder !== "" && { folder }),
    ...(projectPath !== "" && { projectPath }),
  }
}

// The server picks a user mini-app's run once, when attaching: going to or from `background` moves it to
// another run, so it attaches again; any other change keeps the run and the open page.
export const attachKey = (key: string, app: MiniApp | undefined): string =>
  app?.scope === "user" && app.display === "background" ? `${key}\0background` : key

// The output is kept to the end of the bounded buffer the server keeps, so a long run does not grow the window.
export const OUTPUT_LIMIT = 200_000
