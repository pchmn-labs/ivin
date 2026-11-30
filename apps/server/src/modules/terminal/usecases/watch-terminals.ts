import { Effect, Stream } from "effect"
import { Terminals } from "./terminals.ts"

export const watchTerminals = (sessionId: string) =>
  Stream.unwrap(Effect.map(Terminals, (terminals) => terminals.watch(sessionId)))
