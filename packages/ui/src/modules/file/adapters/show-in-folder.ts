// Undefined outside the desktop app, where no file manager can be opened.
export const desktopPlatform = (): string | undefined =>
  (window as { ivin?: Window["ivin"] }).ivin?.platform

export const showInFolder = (path: string): Promise<string | null> =>
  window.ivin.showInFolder(path).catch((error: unknown) => String(error))

export const openWithDefaultApp = (path: string): Promise<string | null> =>
  window.ivin.openPath(path).catch((error: unknown) => String(error))

export const openFolder = (path: string): Promise<boolean | string> =>
  window.ivin.openFolder(path).catch((error: unknown) => String(error))

export const moveToTrash = (path: string): Promise<string | null> =>
  window.ivin.trashPath(path).catch((error: unknown) => String(error))
