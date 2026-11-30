import { useOpenTerminal, useOpenView, type NotifyOptions } from "@ivin/plugin-api/ui"

// A failure shows as a notification: the command runs from a key, with no place on screen of its own.
export function useNewTerminal(notify: (notification: NotifyOptions) => void) {
  const openTerminal = useOpenTerminal()
  const openView = useOpenView()
  return async (sessionId: string) => {
    const opened = await openTerminal(sessionId)
    if ("failure" in opened) return notify({ message: opened.failure.text })
    const failure = await openView(sessionId, "terminal/shell", { terminalId: opened.terminal.id })
    if (failure) notify({ message: failure.text })
  }
}
