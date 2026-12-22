import { Cause, Effect, Layer, Queue, Stream } from "effect"
import { watch } from "node:fs"
import { FolderWatcher, FolderWatchFailed } from "../usecases/folder-watcher.ts"

const failed = (error: unknown) =>
  new FolderWatchFailed({ message: error instanceof Error ? error.message : String(error) })

export const layerFsFolderWatcher = Layer.succeed(FolderWatcher)({
  open: (folder, skip) =>
    Effect.gen(function* () {
      const paths = yield* Queue.unbounded<string, FolderWatchFailed | Cause.Done>()
      const queued = new Set<string>()
      yield* Effect.acquireRelease(
        Effect.try({
          try: () =>
            // On Linux, Node walks the folder and watches each subfolder that `ignore` lets through.
            watch(folder, { recursive: true, ignore: skip }, (_, name) => {
              if (name === null || queued.has(name) || skip(name)) return
              // Holds each path once until read, so it grows with the folder, not with its events.
              queued.add(name)
              Queue.offerUnsafe(paths, name)
            }).on("error", (error) => Queue.failCauseUnsafe(paths, Cause.fail(failed(error)))),
          catch: failed,
        }),
        (watcher) => Effect.sync(() => watcher.close()),
      )
      return Stream.fromQueue(paths).pipe(
        Stream.tap((name) => Effect.sync(() => queued.delete(name))),
      )
    }),
})
