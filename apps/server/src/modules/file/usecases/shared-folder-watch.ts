import { Context, Effect, Layer, type Scope, type Stream } from "effect"
import { FolderWatcher, FolderWatchFailed } from "./folder-watcher.ts"
import { makeSharedStreams } from "./shared-streams.ts"

export class SharedFolderWatch extends Context.Service<
  SharedFolderWatch,
  {
    // One watcher per folder, opened with the first reader and closed with the last; the
    // latest `skip` passed for the folder applies.
    readonly subscribe: (
      folder: string,
      skip?: (path: string) => boolean,
    ) => Effect.Effect<Stream.Stream<string | FolderWatchFailed>, FolderWatchFailed, Scope.Scope>
  }
>()("ivin/server/SharedFolderWatch") {}

export const layerSharedFolderWatch = Layer.effect(SharedFolderWatch)(
  Effect.gen(function* () {
    const watcher = yield* FolderWatcher
    const skips = new Map<string, (path: string) => boolean>()
    // Readers waiting to join a folder's watcher: their skip must outlive a watcher closing meanwhile.
    const joining = new Map<string, number>()
    const feeds = makeSharedStreams<string | FolderWatchFailed, FolderWatchFailed>(
      (folder) =>
        Effect.suspend(() => {
          const opened = skips.get(folder)
          // A watcher opened since, after this one failed, keeps the skip it was given.
          return Effect.addFinalizer(() =>
            Effect.sync(() => {
              if ((joining.get(folder) ?? 0) === 0 && skips.get(folder) === opened)
                skips.delete(folder)
            }),
          )
        }).pipe(Effect.andThen(watcher.open(folder, (path) => skips.get(folder)?.(path) ?? false))),
      (error) =>
        error instanceof FolderWatchFailed
          ? error
          : new FolderWatchFailed({ message: String(error) }),
    )
    return {
      subscribe: (folder, skip) =>
        Effect.suspend(() => {
          if (skip !== undefined) skips.set(folder, skip)
          joining.set(folder, (joining.get(folder) ?? 0) + 1)
          return feeds.subscribe(folder).pipe(
            Effect.ensuring(
              Effect.sync(() => {
                const left = (joining.get(folder) ?? 1) - 1
                if (left === 0) joining.delete(folder)
                else joining.set(folder, left)
              }),
            ),
          )
        }),
    }
  }),
)
