import { Deferred, Effect, Stream } from "effect"
import { Atom } from "effect/reactivity"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

// One `file.watch` stream per folder, multicast to every reader.
const sharedFamily = Atom.family((key: string) => {
  const [sessionId = "", folder = ""] = key.split("\n")
  return serverRuntime.atom(
    Effect.gen(function* () {
      const client = yield* ServerClient
      const opened = yield* Deferred.make<void>()
      const watch = client["file.watch"]({ sessionId, folder }).pipe(
        Stream.onStart(Deferred.succeed(opened, undefined)),
      )
      const shared = yield* Stream.share(watch, { capacity: 64 })
      // A reader's first read waits for the watch, or a change made in between would be missed.
      yield* Effect.forkScoped(Stream.runDrain(shared))
      yield* Deferred.await(opened)
      return shared
    }),
  )
})

// Each batch of paths changed on disk in `folder`, none missed, while the reading atom is mounted.
// A first read goes out once this resolves, or a change made before the watch opens is missed.
export const folderWatch = (get: Atom.AtomContext, sessionId: string, workingFolder: string) =>
  get.result(sharedFamily(`${sessionId}\n${workingFolder}`))

// Each batch of paths changed on disk in `folder`, while mounted.
const family = Atom.family((key: string) => {
  const [sessionId = "", folder = ""] = key.split("\n")
  return serverRuntime.atom((get) => Stream.unwrap(folderWatch(get, sessionId, folder)))
})

export const folderChangesOf = (sessionId: string, workingFolder: string) =>
  family(`${sessionId}\n${workingFolder}`)
