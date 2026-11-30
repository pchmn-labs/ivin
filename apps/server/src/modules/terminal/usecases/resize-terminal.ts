import { Effect } from "effect"
import { Terminals } from "./terminals.ts"

export const resizeTerminal = (terminalId: string, cols: number, rows: number) =>
  Effect.flatMap(Terminals, (terminals) => terminals.resize(terminalId, cols, rows))
