import { useAtomSet, useAtomValue } from "@effect/atom-react"
import type { TerminalScreenProps } from "@ivin/plugin-api/ui"
import { Cause, Exit } from "effect"
import { useRef, useState } from "react"
import { Button } from "../../../core/components/button/button.tsx"
import { EmptyMessage } from "../../../core/components/empty-message/empty-message.tsx"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { Text } from "../../../core/components/text/text.tsx"
import { useCommandHandler } from "../../command/hooks/use-command-handler.ts"
import { restartTerminalAtom } from "../atoms/restart-terminal.ts"
import { terminalsOf } from "../atoms/watch-terminals.ts"
import { exitMessage } from "../rules/exit-message.ts"
import { restartTerminalFailure } from "../rules/failure-message.ts"
import { DEFAULT_TERMINAL_SIZE, type TerminalMatches } from "../rules/terminal-emulator.ts"
import { TerminalFind } from "./terminal-find.tsx"
import { TerminalSurface, type TerminalSurfaceHandle } from "./terminal-surface.tsx"
import "./terminal-screen.css"

export function TerminalScreen({
  terminalId,
  sessionId,
  findCommand,
  autoFocus,
  onClose,
}: TerminalScreenProps) {
  const terminal = useAtomValue(terminalsOf(sessionId).item(terminalId))
  const loaded = useAtomValue(terminalsOf(sessionId).loaded)
  const surface = useRef<TerminalSurfaceHandle>(null)
  const [finding, setFinding] = useState(false)
  const [focusRequest, setFocusRequest] = useState(0)
  const [matches, setMatches] = useState<TerminalMatches | null>(null)
  const restart = useAtomSet(restartTerminalAtom, { mode: "promiseExit" })
  const message = terminal === undefined ? null : exitMessage(terminal.state)

  const startShell = async () => {
    const exit = await restart({
      terminalId,
      ...(surface.current?.size() ?? DEFAULT_TERMINAL_SIZE),
    })
    if (Exit.isSuccess(exit)) return surface.current?.focus()
    notify({ message: restartTerminalFailure(Cause.squash(exit.cause)).text })
  }
  const closeFind = () => {
    setFinding(false)
    setMatches(null)
    surface.current?.clearFind()
    surface.current?.focus()
  }
  useCommandHandler(
    findCommand ?? "",
    () => {
      setFinding(true)
      setFocusRequest((request) => request + 1)
    },
    findCommand !== undefined,
  )

  if (loaded && terminal === undefined) {
    return (
      <div className="iv-terminal-screen iv-terminal-screen--gone">
        <EmptyMessage>This terminal was closed.</EmptyMessage>
        {onClose && (
          <Button variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
        )}
      </div>
    )
  }

  return (
    <div className="iv-terminal-screen">
      <div className="iv-terminal-screen__surface">
        <TerminalSurface
          ref={surface}
          terminalId={terminalId}
          sessionId={sessionId}
          {...(autoFocus !== undefined && { autoFocus })}
          onMatches={setMatches}
          {...(message !== null && { onEnter: () => void startShell() })}
        />
        {finding && (
          <TerminalFind
            surface={surface}
            matches={matches}
            focusRequest={focusRequest}
            onClose={closeFind}
          />
        )}
      </div>
      {message !== null && (
        <div className="iv-terminal-screen__exit" role="status">
          <span className="iv-terminal-screen__dot" aria-hidden />
          <Text size="sm" tone={terminal?.state._tag === "failed" ? "danger" : "muted"}>
            {message}
          </Text>
          <Button variant="ghost" size="sm" onClick={() => void startShell()}>
            Start a new shell
          </Button>
        </div>
      )}
    </div>
  )
}
