import { Effect } from "effect"
import { Atom, AtomRegistry, type AsyncResult } from "effect/reactivity"

export interface FedState<A> {
  readonly value: Atom.Atom<A>
  readonly status: Atom.Atom<AsyncResult.AsyncResult<unknown, unknown>>
  readonly set: (next: A) => Effect.Effect<void, never, AtomRegistry.AtomRegistry>
  readonly loaded: Atom.Atom<boolean>
  // Null until the load or a write has given the value.
  readonly get: Effect.Effect<A | null, never, AtomRegistry.AtomRegistry>
}

// A value loaded once while something reads it, then written by mutations; a write made before the load ends wins.
export const makeFedState = <A, R, ER, E>(options: {
  readonly initial: A
  readonly runtime: Atom.AtomRuntime<R, ER>
  readonly load: Effect.Effect<A, E, R | AtomRegistry.AtomRegistry>
  // A per-key fed state passes `KeyedValues.of(key)`: a kept-alive atom per key is never freed.
  readonly state?: Atom.Writable<A | null>
}): FedState<A> => {
  const state = options.state ?? Atom.keepAlive(Atom.make<A | null>(null))
  const feed = options.runtime.atom(
    Effect.yieldNow.pipe(
      Effect.andThen(options.load),
      Effect.andThen((loaded) => Atom.update(state, (current) => current ?? loaded)),
    ),
  )
  const live = Atom.readable((get) => {
    get(feed)
  })
  const value = Atom.readable((get) => {
    get(live)
    return get(state) ?? options.initial
  })
  const loaded = Atom.readable((get) => {
    get(live)
    return get(state) !== null
  })
  return {
    value,
    loaded,
    status: feed,
    set: (next) => Atom.set(state, next),
    get: Effect.gen(function* () {
      const registry = yield* AtomRegistry.AtomRegistry
      return registry.get(state)
    }),
  }
}
