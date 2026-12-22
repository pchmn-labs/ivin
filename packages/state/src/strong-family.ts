export interface StrongFamily<K, T> {
  (key: K): T
  // The next call with a dropped key makes a new value.
  readonly drop: (match: (key: K) => boolean) => void
}

// Unlike `Atom.family`, entries are never collected: a key always gets the same value until it is dropped.
export const strongFamily = <K, T>(make: (key: K) => T): StrongFamily<K, T> => {
  const cache = new Map<K, T>()
  const get = (key: K) => {
    let value = cache.get(key)
    if (value === undefined) {
      value = make(key)
      cache.set(key, value)
    }
    return value
  }
  return Object.assign(get, {
    drop: (match: (key: K) => boolean) => {
      for (const key of cache.keys()) if (match(key)) cache.delete(key)
    },
  })
}
