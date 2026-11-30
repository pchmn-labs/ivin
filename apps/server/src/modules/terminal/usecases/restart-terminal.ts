import { Effect } from "effect"
import { Terminals } from "./terminals.ts"

export const restartTerminal = (terminalId: string, cols: number, rows: number) =>
  Effect.flatMap(Terminals, (terminals) => terminals.restart(terminalId, cols, rows))
