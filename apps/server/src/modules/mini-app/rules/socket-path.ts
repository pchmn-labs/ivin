// macOS allows 104 bytes in a unix socket's path and Linux 108, the closing NUL included.
const PATH_LIMIT = 103

// The first folder whose socket path for `name` fits the OS's limit, null when none does.
export const socketFolderFor = (candidates: ReadonlyArray<string>, name: string) =>
  candidates.find((folder) => new TextEncoder().encode(`${folder}/${name}`).length <= PATH_LIMIT) ??
  null
