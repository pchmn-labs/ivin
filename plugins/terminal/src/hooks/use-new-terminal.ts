import { useOpenTerminal, useOpenView, type NotifyOptions } from "@ivin/plugin-api/ui"

// Opens a terminal for the session and shows it; a failure is shown as a notification.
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
