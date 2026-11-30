import { Effect } from "effect"
import { Terminals } from "./terminals.ts"

export const closeTerminal = (terminalId: string) =>
  Effect.flatMap(Terminals, (terminals) => terminals.close(terminalId))
