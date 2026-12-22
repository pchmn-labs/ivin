import { TerminalRpcs } from "@ivin/contracts/terminal"
import { Effect, Stream } from "effect"
import type { Terminal } from "@ivin/contracts/terminal"
import { Atom, AtomRegistry } from "effect/reactivity"
import { strongFamily } from "@ivin/state/strong-family"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { keepUnchanged } from "../rules/same-terminal.ts"

const NONE: ReadonlyArray<Terminal> = []

export const terminalsOf = strongFamily((sessionId: string) => {
  const state = Atom.make<ReadonlyArray<Terminal>>(NONE)
  const loaded = Atom.make(false)
  const feed = serverRuntime.atom(
    Effect.yieldNow.pipe(
      Effect.andThen(
        Effect.gen(function* () {
          const client = yield* rpcClient(TerminalRpcs)
          const registry = yield* AtomRegistry.AtomRegistry
          yield* client["terminal.watch"]({ sessionId }).pipe(
            Stream.runForEach((terminals) =>
              Effect.sync(() => {
                registry.set(state, keepUnchanged(registry.get(state), terminals))
                registry.set(loaded, true)
              }),
            ),
          )
        }),
      ),
    ),
  )
  // Reading it mounts the feed, which watches while a component reads it: an open view or a tab.
  const items = Atom.readable((get) => {
    get(feed)
    return get(state)
  })
  // True once the first list has arrived, so a terminal missing from it is gone, not loading.
  const isLoaded = Atom.readable((get) => {
    get(feed)
    return get(loaded)
  })
  const item = Atom.family((id: string) =>
    Atom.readable((get) => get(items).find((terminal) => terminal.id === id)),
  )
  return { items, item, loaded: isLoaded }
})
