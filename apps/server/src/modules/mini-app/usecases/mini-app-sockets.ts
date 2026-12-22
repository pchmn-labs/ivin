import { Context, Data, type Effect, type Scope, type Stream } from "effect"

export class MiniAppSocketFailed extends Data.TaggedError("MiniAppSocketFailed")<{
  readonly message: string
}> {}

export interface MiniAppConnection {
  // One JSON-RPC message per line; ends when the connection closes.
  readonly lines: Stream.Stream<string>
  readonly write: (line: string) => void
  readonly close: () => void
}

export interface MiniAppSocketsService {
  // Listens on a new unix socket until the scope closes, serving each connection with `serve`.
  readonly listen: (
    serve: (connection: MiniAppConnection) => Effect.Effect<void>,
  ) => Effect.Effect<{ readonly path: string }, MiniAppSocketFailed, Scope.Scope>
}

// Null when mini-apps get no channel.
export const MiniAppSockets = Context.Reference<MiniAppSocketsService | null>(
  "ivin/server/MiniAppSockets",
  { defaultValue: () => null },
)
