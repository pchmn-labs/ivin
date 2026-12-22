import { sep } from "node:path"
import { Deferred, Effect, type Scope } from "effect"
import type { Variables } from "./harness-variables.ts"

const isWithin = (folder: string, path: string) =>
  path === folder || path.startsWith(folder.endsWith(sep) ? folder : folder + sep)

const variablesLine = (variables: Variables) => JSON.stringify(variables)

// What a harness run with some variables learned about a working folder with its extra directories, until one of them goes.
export const folderCache = <A, E>(scope: Scope.Scope) => {
  const kept = new Map<string, A>()
  const asking = new Map<string, Deferred.Deferred<A, E>>()
  let current: string | null = null
  // Part of each key, so an answer asked for before a change of variables is never kept after it.
  let generation = 0
  return {
    keyOf: (cwd: string, extraDirectories: readonly string[], variables: Variables) =>
      [cwd, ...extraDirectories, variablesLine(variables), generation].join("\n"),
    // Drops what was learned with other variables, so going back to them asks again.
    keepOnly: (variables: Variables) => {
      const line = variablesLine(variables)
      if (current !== null && current !== line) {
        generation++
        kept.clear()
      }
      current = line
    },
    get: (key: string) => kept.get(key),
    set: (key: string, value: A) => {
      if (key.endsWith(`\n${generation}`)) kept.set(key, value)
    },
    delete: (key: string) => void kept.delete(key),
    // Callers asking at the same time share one run, which a caller leaving does not interrupt.
    once: (key: string, ask: Effect.Effect<A, E>): Effect.Effect<A, E> =>
      Effect.suspend(() => {
        const running = asking.get(key)
        if (running) return Deferred.await(running)
        const deferred = Deferred.makeUnsafe<A, E>()
        asking.set(key, deferred)
        return ask.pipe(
          Effect.onExit((exit) =>
            Effect.sync(() => {
              asking.delete(key)
              Deferred.doneUnsafe(deferred, exit)
            }),
          ),
          Effect.forkIn(scope),
          Effect.andThen(Deferred.await(deferred)),
        )
      }),
    forgetFolder: (folder: string) =>
      Effect.sync(() => {
        for (const key of kept.keys())
          if (key.split("\n").some((path) => isWithin(folder, path))) kept.delete(key)
      }),
  }
}
