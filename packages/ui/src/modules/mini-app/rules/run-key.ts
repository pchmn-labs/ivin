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

// The output is kept to the end of the bounded buffer the server keeps, so a long run does not grow the window.
export const OUTPUT_LIMIT = 200_000
