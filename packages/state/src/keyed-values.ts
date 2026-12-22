import { Atom } from "effect/reactivity"

export interface KeyedValues<V> {
  readonly of: (key: string) => Atom.Writable<V>
  readonly drop: Atom.Writable<void, (key: string) => boolean>
}

// One kept-alive map, not a kept-alive atom per key: the registry never removes a kept-alive node.
export const makeKeyedValues = <V>(initial: V): KeyedValues<V> => {
  const values = Atom.keepAlive(Atom.make<ReadonlyMap<string, V>>(new Map()))
  const of = Atom.family((key: string) =>
    Atom.writable(
      (get) => {
        const all = get(values)
        return all.has(key) ? (all.get(key) as V) : initial
      },
      (ctx, value: V) => {
        const all = ctx.get(values)
        // An unchanged value keeps the map, so the readers of other keys are not woken.
        if ((all.has(key) ? all.get(key) : initial) === value) return
        const next = new Map(all)
        if (value === initial) next.delete(key)
        else next.set(key, value)
        ctx.set(values, next)
      },
    ),
  )
  const drop = Atom.writable(
    () => undefined,
    (ctx, match: (key: string) => boolean) => {
      const all = ctx.get(values)
      const next = new Map([...all].filter(([key]) => !match(key)))
      if (next.size !== all.size) ctx.set(values, next)
    },
  )
  return { of, drop }
}
