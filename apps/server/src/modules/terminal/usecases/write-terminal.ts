import { Effect } from "effect"
import { Terminals } from "./terminals.ts"

export const writeTerminal = (terminalId: string, data: string) =>
  Effect.flatMap(Terminals, (terminals) => terminals.write(terminalId, data))
