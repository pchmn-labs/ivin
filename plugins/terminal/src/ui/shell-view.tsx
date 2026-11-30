import { TerminalScreen, type ViewProps } from "@ivin/plugin-api/ui"

export function ShellView({ sessionId, params, close }: ViewProps) {
  const { terminalId } = params
  if (typeof terminalId !== "string") return null
  return (
    <TerminalScreen
      sessionId={sessionId}
      terminalId={terminalId}
      findCommand="terminal.find"
      autoFocus
      onClose={close}
    />
  )
}
