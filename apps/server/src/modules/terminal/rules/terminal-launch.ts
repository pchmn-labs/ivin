export interface ShellCommand {
  readonly command: string
  readonly args: readonly string[]
}

export const loginShell = (
  env: Record<string, string | undefined>,
  platform: string,
): ShellCommand => ({
  command: env["SHELL"] || (platform === "darwin" ? "/bin/zsh" : "/bin/sh"),
  args: ["-l"],
})

// The server's own `IVIN_*` and Electron's variables mean nothing to a shell; `ivin` needs the socket.
const KEPT = new Set(["IVIN_SOCKET", "IVIN_HOME"])

export const terminalEnv = (
  env: Record<string, string | undefined>,
  sessionId: string,
): Record<string, string> => {
  const kept: Record<string, string> = {}
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined) continue
    if (name.startsWith("ELECTRON_") || (name.startsWith("IVIN_") && !KEPT.has(name))) continue
    kept[name] = value
  }
  return { ...kept, TERM: "xterm-256color", COLORTERM: "truecolor", IVIN_SESSION_ID: sessionId }
}

export const shellName = (command: string) =>
  command.slice(command.lastIndexOf("/") + 1).replace(/^-/, "")

export const isBusy = (foreground: string, shell: string) =>
  shellName(foreground) !== shellName(shell)

export const isInsideFolder = (folder: string, path: string) =>
  folder === path || folder.startsWith(`${path}/`)
