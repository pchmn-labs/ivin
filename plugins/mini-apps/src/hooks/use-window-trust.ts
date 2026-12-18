import { useSyncExternalStore } from "react"

export interface AskedTrust {
  readonly appId: string
  readonly project: string
  readonly folder: string | undefined
}

let asked: ReadonlyArray<AskedTrust> = []
const listeners = new Set<() => void>()
const set = (next: ReadonlyArray<AskedTrust>) => {
  asked = next
  for (const listener of listeners) listener()
}
const same = (a: AskedTrust, b: AskedTrust) =>
  a.appId === b.appId && a.project === b.project && a.folder === b.folder

// Mini-apps whose window opened waiting for trust, asked one after the other in ivin's window.
export const askWindowTrust = (next: AskedTrust) =>
  set([...asked.filter((one) => !same(one, next)), next])
export const clearWindowTrust = (done: AskedTrust) => set(asked.filter((one) => !same(one, done)))

export const useAskedWindowTrust = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => asked[0] ?? null,
  )
