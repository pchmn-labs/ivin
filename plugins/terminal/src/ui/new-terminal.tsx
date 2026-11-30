import {
  IconButton,
  useCommandHandler,
  useKeyHint,
  useSelectedSessionId,
  type NotifyOptions,
} from "@ivin/plugin-api/ui"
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

export function NewTerminalCorner({
  sessionId,
  notify,
}: {
  sessionId: string
  notify: (n: NotifyOptions) => void
}) {
  const newTerminal = useNewTerminal(notify)
  const tooltip = useKeyHint("New terminal", "terminal.new")
  return (
    <IconButton
      icon="terminal"
      label="New terminal"
      tooltip={tooltip}
      size="sm"
      variant="ghost"
      onClick={() => void newTerminal(sessionId)}
    />
  )
}
