import { FileRpcs, type FolderChange, type FolderWatchStopped } from "@ivin/contracts/file"
import { Deferred, Effect, Exit, PubSub, Stream } from "effect"
import { Atom } from "effect/reactivity"
import { notifyUntilClosed } from "../../../core/components/notification/notification-manager.ts"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { fileName } from "../rules/file-name.ts"

// Folders whose stopped watch is already announced; one notification per folder, not per reader.
const announced = new Set<string>()

const announceStopped = (folder: string, announcedHere: Set<string>) =>
  Effect.sync(() => {
    if (announced.has(folder)) return
    announced.add(folder)
    announcedHere.add(folder)
    notifyUntilClosed({
      message: `ivin can no longer watch ${fileName(folder)}, so the Changes and Files tabs stop updating for it. Close and reopen the session's tab to try again.`,
    })
  })

// One reader for `stream`, which starts at once and hands each element, and its failure, to every subscriber.
const multicast = Effect.fnUntraced(function* <E>(
  stream: Stream.Stream<FolderChange | FolderWatchStopped, E>,
) {
  const pubsub = yield* PubSub.unbounded<FolderChange>()
  const failed = yield* Deferred.make<never, E>()
  const announcedHere = new Set<string>()
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => announcedHere.forEach((folder) => announced.delete(folder))),
  )
  yield* stream.pipe(
    Stream.runForEach((element) =>
      "watchStopped" in element
        ? announceStopped(element.folder, announcedHere)
        : PubSub.publish(pubsub, element),
    ),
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
