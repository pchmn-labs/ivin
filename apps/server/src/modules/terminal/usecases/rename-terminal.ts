import { Effect } from "effect"
import { Terminals } from "./terminals.ts"

export const renameTerminal = (terminalId: string, title: string | null) =>
  Effect.flatMap(Terminals, (terminals) => terminals.rename(terminalId, title))
