import { Effect, Stream } from "effect"
import { Atom } from "effect/reactivity"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"
import { makeOutputQueue, pushOutput } from "../rules/output-queue.ts"

// Not kept alive: the queue and the stream live while a screen shows the terminal, and a screen that mounts again gets a new snapshot.
export const outputQueueOf = Atom.family((_terminalId: string) => Atom.make(makeOutputQueue()))

export const terminalOutputOf = Atom.family((terminalId: string) =>
  serverRuntime.atom((get) =>
    Effect.gen(function* () {
      const client = yield* ServerClient
      const queue = get(outputQueueOf(terminalId))
      let overflowed = true
      while (overflowed) {
        overflowed = false
        yield* client["terminal.output"]({ terminalId }).pipe(
          Stream.runForEachWhile((event) =>
            Effect.sync(() => {
              overflowed = pushOutput(queue, event)
              return !overflowed
            }),
          ),
        )
      }
    }),
  ),
)
