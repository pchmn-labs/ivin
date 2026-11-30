export const fileUri = (path: string) =>
  `file://${path.split("/").map(encodeURIComponent).join("/")}`
