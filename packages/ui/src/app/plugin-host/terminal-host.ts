import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { Cause, Exit } from "effect"
import type { UiHost } from "@ivin/plugin-api/ui"
import { terminalsOf } from "../../modules/terminal/atoms/watch-terminals.ts"
import { DEFAULT_TERMINAL_SIZE } from "../../modules/terminal/rules/terminal-emulator.ts"
import { openTerminalAtom } from "../../modules/terminal/atoms/open-terminal.ts"
import { restartTerminalAtom } from "../../modules/terminal/atoms/restart-terminal.ts"
import { renameTerminalAtom } from "../../modules/terminal/atoms/rename-terminal.ts"
import { closeTerminalAtom } from "../../modules/terminal/atoms/close-terminal.ts"
import {
  closeTerminalFailure,
  openTerminalFailure,
  renameTerminalFailure,
  restartTerminalFailure,
} from "../../modules/terminal/rules/failure-message.ts"
import { failureOf } from "./shared.ts"

const useTerminals: UiHost["useTerminals"] = (sessionId) =>
  useAtomValue(terminalsOf(sessionId).items)

const useTerminal: UiHost["useTerminal"] = (sessionId, terminalId) =>
  useAtomValue(terminalsOf(sessionId).item(terminalId))

const useOpenTerminal: UiHost["useOpenTerminal"] = () => {
  const open = useAtomSet(openTerminalAtom, { mode: "promiseExit" })
  return async (sessionId, folder) => {
    const exit = await open({
      sessionId,
      ...(folder !== undefined && folder !== "" && { folder }),
      ...DEFAULT_TERMINAL_SIZE,
    })
    return Exit.isSuccess(exit)
      ? { terminal: exit.value }
      : { failure: openTerminalFailure(Cause.squash(exit.cause)) }
  }
}

const useRestartTerminal: UiHost["useRestartTerminal"] = () => {
  const restart = useAtomSet(restartTerminalAtom, { mode: "promiseExit" })
  return async (terminalId, size = DEFAULT_TERMINAL_SIZE) =>
    failureOf(await restart({ terminalId, ...size }), restartTerminalFailure)
}

const useRenameTerminal: UiHost["useRenameTerminal"] = () => {
  const rename = useAtomSet(renameTerminalAtom, { mode: "promiseExit" })
  return async (terminalId, title) =>
    failureOf(await rename({ terminalId, title }), renameTerminalFailure)
}

const useCloseTerminal: UiHost["useCloseTerminal"] = () => {
  const close = useAtomSet(closeTerminalAtom, { mode: "promiseExit" })
  return async (terminalId) => failureOf(await close({ terminalId }), () => closeTerminalFailure)
}

export const terminalHost = {
  useTerminals,
  useTerminal,
  useOpenTerminal,
  useRestartTerminal,
  useRenameTerminal,
  useCloseTerminal,
} satisfies Partial<UiHost>
