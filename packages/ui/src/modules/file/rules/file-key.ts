export const fileKey = (sessionId: string, workingFolder: string, path: string) =>
  `${sessionId}\n${workingFolder}\n${path}`

export const isKeyOfSession = (key: string, sessionId: string) => key.startsWith(`${sessionId}\n`)
