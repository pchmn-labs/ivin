import { sep } from "node:path"
import { Deferred, Effect } from "effect"

const isWithin = (folder: string, path: string) =>
  path === folder || path.startsWith(folder.endsWith(sep) ? folder : folder + sep)

// What a harness learned about a working folder with its extra directories, until one of them goes.
export const folderCache = <A, E>() => {
  const kept = new Map<string, A>()
  const asking = new Map<string, Deferred.Deferred<A, E>>()
  return {
    keyOf: (cwd: string, extraDirectories: readonly string[]) =>
      [cwd, ...extraDirectories].join("\n"),
    get: (key: string) => kept.get(key),
    set: (key: string, value: A) => void kept.set(key, value),
    delete: (key: string) => void kept.delete(key),
    // Callers asking at the same time share one run, which a caller leaving does not interrupt.
    once: (key: string, ask: Effect.Effect<A, E>): Effect.Effect<A, E> =>
      Effect.suspend(() => {
        const running = asking.get(key)
        if (running) return Deferred.await(running)
        const deferred = Deferred.makeUnsafe<A, E>()
        asking.set(key, deferred)
        Effect.runFork(
          ask.pipe(
            Effect.onExit((exit) =>
              Effect.sync(() => {
                asking.delete(key)
                Deferred.doneUnsafe(deferred, exit)
              }),
            ),
          ),
        )
        return Deferred.await(deferred)
      }),
    forgetFolder: (folder: string) =>
      Effect.sync(() => {
        for (const key of kept.keys())
          if (key.split("\n").some((path) => isWithin(folder, path))) kept.delete(key)
      }),
  }
}
