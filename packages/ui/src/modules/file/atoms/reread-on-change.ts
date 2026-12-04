import { Effect, Stream } from "effect"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

// Runs `read` once, then again after each batch of changes on disk in `folder`.
export const rereadOnChange = <A, E>(
  sessionId: string,
  folder: string,
  read: (client: ServerClient["Service"]) => Effect.Effect<A, E>,
) =>
  serverRuntime.atom(
    Stream.unwrap(
      Effect.gen(function* () {
        const client = yield* ServerClient
        return Stream.merge(
          Stream.make(undefined),
          client["file.watch"]({ sessionId, folder }),
        ).pipe(
          // A read sees every change before it, so changes during one need a single read after it.
          Stream.buffer({ capacity: 1, strategy: "sliding" }),
          Stream.mapEffect(() => read(client)),
        )
      }),
    ),
  )
