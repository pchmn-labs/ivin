import {
  useCloseTerminal,
  useRenameTerminal,
  useTerminal,
  type ViewLive,
  type ViewProps,
} from "@ivin/plugin-api/ui"

export function useShellLive({
  sessionId,
  params,
}: Pick<ViewProps, "sessionId" | "params">): ViewLive {
  const terminalId = typeof params["terminalId"] === "string" ? params["terminalId"] : ""
  const terminal = useTerminal(sessionId, terminalId)
  const rename = useRenameTerminal()
  const close = useCloseTerminal()
  return {
    ...(terminal !== undefined && { title: terminal.title }),
    rename: (name) => void rename(terminalId, name),
    closing: {
      confirmation: terminal?.busy
        ? {
            title: `Close the terminal and stop ${terminal.title}?`,
            description: "The process running in it stops.",
            confirmLabel: "Stop and close",
          }
        : null,
      onClose: () => void close(terminalId),
    },
  }
}
