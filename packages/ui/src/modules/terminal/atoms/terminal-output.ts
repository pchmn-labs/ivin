import { Effect, Stream } from "effect"
import { Atom } from "effect/reactivity"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"
import { makeOutputQueue, pushOutput } from "../rules/output-queue.ts"

// Past this much unwritten output the feed stops reading, so the server sends a snapshot instead.
export const QUEUE_LIMIT = 4_000_000

const idle = () => new Promise<void>((resolve) => setTimeout(resolve, 8))

// Not kept alive: the queue and the stream live while a screen shows the terminal, and a screen that mounts again gets a new snapshot.
export const outputQueueOf = Atom.family((_terminalId: string) => Atom.make(makeOutputQueue()))

export const terminalOutputOf = Atom.family((terminalId: string) =>
  serverRuntime.atom((get) =>
    Effect.gen(function* () {
      const client = yield* ServerClient
      const queue = get(outputQueueOf(terminalId))
      yield* client["terminal.output"]({ terminalId }).pipe(
        Stream.runForEach((event) =>
          Effect.gen(function* () {
            pushOutput(queue, event)
            while (queue.size > QUEUE_LIMIT) yield* Effect.promise(idle)
          }),
        ),
      )
    }),
  ),
)
