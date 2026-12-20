import { FileRpcs } from "@ivin/contracts/file"
import { Deferred, Effect, Exit, PubSub, Stream } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

// One reader for `stream`, which starts at once and hands each element, and its failure, to every subscriber.
const multicast = Effect.fnUntraced(function* <A, E>(stream: Stream.Stream<A, E>) {
  const pubsub = yield* PubSub.unbounded<A>()
  const failed = yield* Deferred.make<never, E>()
  yield* stream.pipe(
    Stream.runForEach((element) => PubSub.publish(pubsub, element)),
    Effect.onExit((exit) =>
      Exit.isFailure(exit) ? Deferred.failCause(failed, exit.cause) : Effect.void,
    ),
    // Opens the watch before a reader's first read, which a change made in between would miss.
    Effect.forkScoped({ startImmediately: true }),
  )
  return Stream.fromPubSub(pubsub).pipe(Stream.interruptWhen(Deferred.await(failed)))
})

// One `file.watch` stream per folder, multicast to every reader.
const sharedFamily = Atom.family((key: string) => {
  const [sessionId = "", folder = ""] = key.split("\n")
  return serverRuntime.atom(
    Effect.gen(function* () {
      const client = yield* rpcClient(FileRpcs)
      return yield* multicast(client["file.watch"]({ sessionId, folder }))
    }),
  )
})

// Each batch of paths changed on disk in `folder` while the reading atom is mounted; read
// the folder once this resolves.
export const folderWatch = (get: Atom.AtomContext, sessionId: string, workingFolder: string) =>
  get.result(sharedFamily(`${sessionId}\n${workingFolder}`))

// Each batch of paths changed on disk in `folder`, while mounted.
const family = Atom.family((key: string) => {
  const [sessionId = "", folder = ""] = key.split("\n")
  return serverRuntime.atom((get) => Stream.unwrap(folderWatch(get, sessionId, folder)))
})

export const folderChangesOf = (sessionId: string, workingFolder: string) =>
  family(`${sessionId}\n${workingFolder}`)
