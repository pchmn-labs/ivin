const absoluteOf = (workingFolder: string, path: string) =>
  path.startsWith("/") ? path : `${workingFolder.replace(/\/+$/, "")}/${path}`

// The `file://` URI the language server knows a file by.
export const fileUri = (workingFolder: string, path: string): string =>
  `file://${absoluteOf(workingFolder, path).split("/").map(encodeURIComponent).join("/")}`

// Servers differ in which characters of a path they escape, so two URIs name one file when they decode alike.
export const sameUri = (a: string, b: string): boolean => {
  if (a === b) return true
  try {
    return decodeURIComponent(a) === decodeURIComponent(b)
  } catch {
    return false
  }
}
