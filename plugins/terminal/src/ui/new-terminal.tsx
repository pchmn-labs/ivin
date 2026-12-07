import { useCommandHandler, useSelectedSessionId, type NotifyOptions } from "@ivin/plugin-api/ui"
import { useNewTerminal } from "../hooks/use-new-terminal.ts"

export function NewTerminalCommand({ notify }: { notify: (n: NotifyOptions) => void }) {
  const sessionId = useSelectedSessionId()
  const newTerminal = useNewTerminal(notify)
  useCommandHandler(
    "terminal.new",
    () => sessionId && void newTerminal(sessionId),
    sessionId !== null,
  )
  return null
}
