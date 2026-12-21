import { Cause, Effect, Layer, Queue, Stream } from "effect"
import { watch } from "node:fs"
import { FolderWatcher, FolderWatchFailed } from "../usecases/folder-watcher.ts"

const QUEUE_CAPACITY = 10_000

const failed = (error: unknown) =>
  new FolderWatchFailed({ message: error instanceof Error ? error.message : String(error) })

export const layerFsFolderWatcher = Layer.succeed(FolderWatcher)({
  open: (folder, skip) =>
    Effect.gen(function* () {
      const paths = yield* Queue.bounded<string, FolderWatchFailed | Cause.Done>(QUEUE_CAPACITY)
      const queued = new Set<string>()
      let overflowed = false
      yield* Effect.acquireRelease(
        Effect.try({
          try: () =>
            // On Linux, Node walks the folder and watches each subfolder that `ignore` lets through.
            watch(folder, { recursive: true, ignore: skip }, (_, name) => {
              if (name === null || queued.has(name) || skip(name)) return
              if (!Queue.offerUnsafe(paths, name)) {
                overflowed = true
                return
              }
              queued.add(name)
            }).on("error", (error) => Queue.failCauseUnsafe(paths, Cause.fail(failed(error)))),
          catch: failed,
        }),
        (watcher) => Effect.sync(() => watcher.close()),
      )
      return Stream.fromQueue(paths).pipe(
        Stream.tap((name) => Effect.sync(() => queued.delete(name))),
        Stream.flatMap((name) => {
          if (!overflowed) return Stream.make(name)
          overflowed = false
          return Stream.make("", name)
        }),
      )
    }),
})
