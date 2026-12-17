// One key for a run: the mini-app and its folder.
export const runKey = (appId: string, folder: string | undefined): string =>
  `${appId}\0${folder ?? ""}`

export const runOfKey = (key: string): { readonly appId: string; readonly folder?: string } => {
  const [appId = "", folder = ""] = key.split("\0")
  return folder === "" ? { appId } : { appId, folder }
}

// The output is kept to the end of the bounded buffer the server keeps, so a long run does not grow the window.
export const OUTPUT_LIMIT = 200_000
