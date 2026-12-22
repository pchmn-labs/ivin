import { TerminalRpcs } from "@ivin/contracts/terminal"
import { Layer } from "effect"
import { layerNodePty } from "../../modules/terminal/adapters/node-pty.ts"
import { closeTerminal } from "../../modules/terminal/usecases/close-terminal.ts"
import { openTerminal } from "../../modules/terminal/usecases/open-terminal.ts"
import { renameTerminal } from "../../modules/terminal/usecases/rename-terminal.ts"
import { resizeTerminal } from "../../modules/terminal/usecases/resize-terminal.ts"
import { restartTerminal } from "../../modules/terminal/usecases/restart-terminal.ts"
import { terminalOutput } from "../../modules/terminal/usecases/terminal-output.ts"
import { layerTerminalPorts } from "../../modules/terminal/usecases/terminal-ports.ts"
import { watchTerminals } from "../../modules/terminal/usecases/watch-terminals.ts"
import { writeTerminal } from "../../modules/terminal/usecases/write-terminal.ts"
import { logFailures } from "./log-failures.ts"

export const layerTerminalAdapters = layerNodePty

export const layerTerminalServices = layerTerminalPorts.pipe(
  Layer.provideMerge(layerTerminalAdapters),
)

export const terminalHandlers = TerminalRpcs.toLayer(
  logFailures(
    TerminalRpcs.of({
      "terminal.open": ({ sessionId, folder, cols, rows }) =>
        openTerminal(sessionId, cols, rows, folder),
      "terminal.restart": ({ terminalId, cols, rows }) => restartTerminal(terminalId, cols, rows),
      "terminal.write": ({ terminalId, data }) => writeTerminal(terminalId, data),
      "terminal.resize": ({ terminalId, cols, rows }) => resizeTerminal(terminalId, cols, rows),
      "terminal.rename": ({ terminalId, title }) => renameTerminal(terminalId, title),
      "terminal.close": ({ terminalId }) => closeTerminal(terminalId),
      "terminal.watch": ({ sessionId }) => watchTerminals(sessionId),
      "terminal.output": ({ terminalId }) => terminalOutput(terminalId),
    }),
  ),
)
