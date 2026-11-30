import { Effect, Stream } from "effect"
import { Terminals } from "./terminals.ts"

export const terminalOutput = (terminalId: string) =>
  Stream.unwrap(Effect.map(Terminals, (terminals) => terminals.output(terminalId)))
